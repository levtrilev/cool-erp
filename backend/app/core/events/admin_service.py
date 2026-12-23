"""Сервис интерфейса администратора репликации (ТЗ replication_admin_ui_1.0 §5–§7).

Бизнес-логика: сводка + иерархия L1→L2, список/карточка задач, управление
подписками (старт/стоп с FK-проверкой), паузы (tenant-скоуп), догон.

Правило №31: flush/изменения — в сервисе, commit — в роутере. Аудит — в роутере.
Изоляция доменов: ядро не читает таблицы доменов; состояние реплики берётся
у обработчика (get_replicated_state), строки источника — у провайдера догона.
"""
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import and_, delete, exists, func, or_, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.domains.models import DomainModel
from app.core.doctypes.models import DoctypeModel
from app.core.events.backfill import (
    get_backfill_provider,
    get_pair_stats,
    run_backfill,
)
from app.core.events.handlers import (
    HANDLER_CATALOG,
    get_last_sync_report,
    sync_registry,
)
from app.core.events.models import (
    CoreReplicationPauseModel,
    CoreReplicationSubscriptionModel,
    CoreReplicationTaskModel,
)
from app.core.events.schemas import (
    CatchUpResponseSchema,
    CatchUpSchema,
    DomainSummarySchema,
    PauseCreateSchema,
    PauseResponseSchema,
    ReplicationSummarySchema,
    StatusCountsSchema,
    StopSubscriptionResponseSchema,
    SubscriptionBriefSchema,
    SubscriptionCreateSchema,
    SubscriptionOptionSchema,
    SubscriptionResponseSchema,
    SubscriptionUpdateSchema,
    TaskItemSchema,
    TaskTypeSummarySchema,
)
from app.core.users.models import UserModel

# Имя таблицы реплики для raw-SQL (защита от инъекций): только [a-z_][a-z0-9_]*
_TABLE_NAME_RE = re.compile(r"^[a-z_][a-z0-9_]*$")

# Служебная группа для aggregate_type вне реестра doctypes (ТЗ §6.2)
UNRECOGNIZED_DOMAIN = "Не распознанные"

# Размер батча удаления строк реплики при stop (ctid-батчи)
_DELETE_BATCH = 1000


def _is_superuser(user: UserModel) -> bool:
    """Суперадмин или нет (явная boundary-приведение, как в core-роутерах)."""
    return bool(user.is_superadmin)


def _resolve_tenant_scope(
    user: UserModel,
    tenant_id_param: uuid.UUID | None,
) -> uuid.UUID | None:
    """Tenant-скоуп для выборок. None = все тенанты (только суперадмин).

    Админ — всегда свой tenant (принудительно); попытка передать чужой
    tenant_id → PermissionError (роутер маппит в 403). Суперадмин — параметр
    (None = все).
    """
    if _is_superuser(user):
        return tenant_id_param
    if tenant_id_param is not None and tenant_id_param != user.tenant_id:
        raise PermissionError("Админ может работать только со своим tenant")
    return user.tenant_id


def _task_filters(
    scope: uuid.UUID | None,
    *,
    aggregate_type: str | None = None,
    target_domain: str | None = None,
    status: str | None = None,
    period_from: datetime | None = None,
    period_to: datetime | None = None,
    incomplete_only: bool = False,
) -> list[Any]:
    """Условия фильтрации задач (tenant-скоуп + период + статусы + фильтры)."""
    conds: list[Any] = []
    if scope is not None:
        conds.append(CoreReplicationTaskModel.tenant_id == scope)
    if aggregate_type is not None:
        conds.append(CoreReplicationTaskModel.aggregate_type == aggregate_type)
    if target_domain is not None:
        conds.append(CoreReplicationTaskModel.target_domain == target_domain)
    if status is not None:
        conds.append(CoreReplicationTaskModel.status == status)
    if period_from is not None:
        conds.append(CoreReplicationTaskModel.created_at >= period_from)
    if period_to is not None:
        conds.append(CoreReplicationTaskModel.created_at <= period_to)
    if incomplete_only:
        conds.append(CoreReplicationTaskModel.status != "completed")
    return conds


def _stuck_condition() -> Any:
    """Условие «зависшей» задачи (ТЗ §6.4): failed ИЛИ (pending/waiting старше
    порога И без паузы). Задачи без tenant_id не могут быть под паузой."""
    threshold = datetime.now(timezone.utc) - timedelta(
        minutes=settings.REPLICATION_STUCK_MINUTES
    )
    paused = exists(
        select(CoreReplicationPauseModel.id).where(
            CoreReplicationPauseModel.tenant_id == CoreReplicationTaskModel.tenant_id,
            CoreReplicationPauseModel.aggregate_type
            == CoreReplicationTaskModel.aggregate_type,
            CoreReplicationPauseModel.target_domain
            == CoreReplicationTaskModel.target_domain,
        )
    )
    return or_(
        CoreReplicationTaskModel.status == "failed",
        and_(
            CoreReplicationTaskModel.status.in_(["pending", "waiting"]),
            CoreReplicationTaskModel.created_at < threshold,
            ~paused,
        ),
    )


def _counts_from_status_map(status_map: dict[str, int]) -> StatusCountsSchema:
    """Собрать StatusCountsSchema из карты {status: count}."""
    completed = status_map.get("completed", 0)
    total = sum(status_map.values())
    return StatusCountsSchema(
        total=total,
        completed=completed,
        pending=status_map.get("pending", 0),
        waiting=status_map.get("waiting", 0),
        processing=status_map.get("processing", 0),
        failed=status_map.get("failed", 0),
        stuck=0,  # заполняется отдельно
        incomplete=total - completed,
    )


def _task_to_schema(task: CoreReplicationTaskModel) -> TaskItemSchema:
    """Задача → TaskItemSchema + aggregate_id из payload (для перехода к документу)."""
    raw_id = task.payload.get("id")
    aggregate_id: uuid.UUID | None = None
    if raw_id:
        try:
            aggregate_id = uuid.UUID(str(raw_id))
        except ValueError:
            aggregate_id = None
    return TaskItemSchema(
        id=task.id,
        operation=task.operation,
        status=task.status,
        attempts=task.attempts,
        last_error=task.last_error,
        created_at=task.created_at,
        processed_at=task.processed_at,
        next_retry_at=task.next_retry_at,
        tenant_id=task.tenant_id,
        aggregate_type=task.aggregate_type,
        target_domain=task.target_domain,
        target_table=task.target_table,
        ordering_key=task.ordering_key,
        sequence_no=task.sequence_no,
        aggregate_id=aggregate_id,
    )


class ReplicationAdminService:
    """Бизнес-логика интерфейса администратора репликации."""

    # ============================================================
    # Сводка + иерархия
    # ============================================================

    async def get_summary(
        self,
        db: AsyncSession,
        *,
        user: UserModel,
        tenant_id: uuid.UUID | None,
        period_from: datetime | None,
        period_to: datetime | None,
        incomplete_only: bool,
    ) -> ReplicationSummarySchema:
        """Свёртка (свёрнутый режим) + иерархия L1→L2 (развёрнутый режим)."""
        scope = _resolve_tenant_scope(user, tenant_id)
        filters = _task_filters(
            scope,
            period_from=period_from,
            period_to=period_to,
            incomplete_only=incomplete_only,
        )

        # pivoted: aggregate_type → {status: count}
        pivot = await db.execute(
            select(
                CoreReplicationTaskModel.aggregate_type,
                CoreReplicationTaskModel.status,
                func.count().label("cnt"),
            )
            .where(*filters)
            .group_by(
                CoreReplicationTaskModel.aggregate_type,
                CoreReplicationTaskModel.status,
            )
        )
        type_status: dict[str, dict[str, int]] = {}
        for row in pivot.all():
            type_status.setdefault(row.aggregate_type, {})[row.status] = row.cnt

        # зависшие по типам
        stuck_rows = await db.execute(
            select(
                CoreReplicationTaskModel.aggregate_type,
                func.count().label("cnt"),
            )
            .where(_stuck_condition(), *filters)
            .group_by(CoreReplicationTaskModel.aggregate_type)
        )
        stuck_by_type: dict[str, int] = {
            row.aggregate_type: row.cnt for row in stuck_rows.all()
        }

        # подписки для L2 (платформенный уровень, группировка по aggregate_type)
        all_subs = (
            await db.execute(select(CoreReplicationSubscriptionModel))
        ).scalars().all()
        subs_by_type: dict[str, list[SubscriptionBriefSchema]] = {}
        for s in all_subs:
            subs_by_type.setdefault(s.aggregate_type, []).append(
                SubscriptionBriefSchema(
                    id=s.id,
                    source_domain=s.source_domain,
                    target_domain=s.target_domain,
                    target_table=s.target_table,
                    is_active=s.is_active,
                )
            )
        subs_total = len(all_subs)
        subs_active = sum(1 for s in all_subs if s.is_active)

        # Типы иерархии: все типы, у которых есть задачи ИЛИ подписки.
        # Типы только с подписками видны с нулевыми счётчиками — иначе
        # остановленная подписка (её задачи удалены) исчезала бы из
        # иерархии, и включить её обратно из интерфейса было бы нельзя.
        hierarchy_types = set(type_status) | set(subs_by_type)

        # карта aggregate_type → (домен-мастер, имя типа)
        domain_map: dict[str, tuple[str, str | None]] = {}
        if hierarchy_types:
            dt_rows = await db.execute(
                select(
                    DoctypeModel.doctype,
                    DoctypeModel.doctype_name,
                    DomainModel.name,
                )
                .join(
                    DomainModel,
                    DoctypeModel.domain_id == DomainModel.id,
                )
                .where(DoctypeModel.doctype.in_(list(hierarchy_types)))
            )
            for row in dt_rows.all():
                domain_map[row.doctype] = (row.name, row.doctype_name)

        # иерархия L1→L2
        is_superuser = _is_superuser(user)
        by_domain: dict[str, DomainSummarySchema] = {}
        overall_status: dict[str, int] = {}
        overall_stuck = 0
        for agg_type in hierarchy_types:
            status_map = type_status.get(agg_type, {})
            for st, cnt in status_map.items():
                overall_status[st] = overall_status.get(st, 0) + cnt
            stuck = stuck_by_type.get(agg_type, 0)
            overall_stuck += stuck

            if agg_type in domain_map:
                domain_name, doctype_name = domain_map[agg_type]
            elif agg_type in subs_by_type:
                # тип вне реестра doctypes, но с подпиской — группируем
                # по исходному домену из подписки (ТЗ §6.2)
                domain_name = subs_by_type[agg_type][0].source_domain
                doctype_name = None
            elif is_superuser:
                # служебная группа видна только суперадмину (ТЗ §6.2)
                domain_name, doctype_name = UNRECOGNIZED_DOMAIN, None
            else:
                continue

            counts = _counts_from_status_map(status_map)
            counts.stuck = stuck
            dom = by_domain.get(domain_name)
            if dom is None:
                dom = DomainSummarySchema(
                    domain=domain_name, counts=StatusCountsSchema(), types=[]
                )
                by_domain[domain_name] = dom
            # агрегируем счётчики типа в счётчики домена
            for field in (
                "total", "completed", "pending", "waiting",
                "processing", "failed", "stuck", "incomplete",
            ):
                setattr(
                    dom.counts,
                    field,
                    getattr(dom.counts, field) + getattr(counts, field),
                )
            dom.types.append(
                TaskTypeSummarySchema(
                    aggregate_type=agg_type,
                    doctype_name=doctype_name,
                    counts=counts,
                    subscriptions=subs_by_type.get(agg_type, []),
                )
            )

        overall_counts = _counts_from_status_map(overall_status)
        overall_counts.stuck = overall_stuck

        # паузы (в скоупе); подписки посчитаны выше из all_subs
        pause_scope = select(func.count()).select_from(CoreReplicationPauseModel)
        if scope is not None:
            pause_scope = pause_scope.where(CoreReplicationPauseModel.tenant_id == scope)
        pauses_active = (await db.execute(pause_scope)).scalar_one()

        # признак конфигурационной ошибки (fail-open реестра, этап 2)
        last_report = get_last_sync_report()
        configuration_error = bool(last_report and last_report.configuration_error)

        # Детерминированный порядок (GROUP BY без ORDER BY в БД порядок не
        # гарантирует): домены — по имени, типы внутри домена — по aggregate_type
        domains = sorted(by_domain.values(), key=lambda d: d.domain)
        for dom in domains:
            dom.types.sort(key=lambda t: t.aggregate_type)

        return ReplicationSummarySchema(
            counts=overall_counts,
            subscriptions_active=subs_active,
            subscriptions_total=subs_total,
            pauses_active=pauses_active,
            configuration_error=configuration_error,
            domains=domains,
        )

    # ============================================================
    # Задачи (L3)
    # ============================================================

    async def get_tasks(
        self,
        db: AsyncSession,
        *,
        user: UserModel,
        tenant_id: uuid.UUID | None,
        aggregate_type: str | None,
        target_domain: str | None,
        status: str | None,
        period_from: datetime | None,
        period_to: datetime | None,
        incomplete_only: bool,
        skip: int,
        limit: int,
    ) -> tuple[list[TaskItemSchema], int]:
        """Список задач (L3) с фильтрами и пагинацией → (items, total)."""
        scope = _resolve_tenant_scope(user, tenant_id)
        filters = _task_filters(
            scope,
            aggregate_type=aggregate_type,
            target_domain=target_domain,
            status=status,
            period_from=period_from,
            period_to=period_to,
            incomplete_only=incomplete_only,
        )
        total = (
            await db.execute(
                select(func.count()).select_from(CoreReplicationTaskModel).where(*filters)
            )
        ).scalar_one()
        rows = await db.execute(
            select(CoreReplicationTaskModel)
            .where(*filters)
            .order_by(
                CoreReplicationTaskModel.created_at.desc(),
                CoreReplicationTaskModel.id.desc(),
            )
            .offset(skip)
            .limit(limit)
        )
        items = [_task_to_schema(t) for t in rows.scalars().all()]
        return items, total

    async def get_task(
        self,
        db: AsyncSession,
        *,
        task_id: uuid.UUID,
        user: UserModel,
    ) -> TaskItemSchema:
        """Карточка задачи; админ видит только задачи своего tenant."""
        task = await db.get(CoreReplicationTaskModel, task_id)
        if task is None:
            raise LookupError("Задача не найдена")
        if not _is_superuser(user) and task.tenant_id != user.tenant_id:
            # чужая задача для админа — «не существует» (ТЗ §2.3/§2.6)
            raise LookupError("Задача не найдена")
        return _task_to_schema(task)

    # ============================================================
    # Подписки
    # ============================================================

    async def list_subscriptions(
        self,
        db: AsyncSession,
        *,
        user: UserModel,
    ) -> list[SubscriptionResponseSchema]:
        """Список подписок + признак «обработчик зарегистрирован» + счётчики.

        Счётчики (отстающие записи, активные строки реплики) — в tenant-скоупе
        зрителя: админ — свой tenant, суперадмин — все тенанты (как догон).
        """
        scope = _resolve_tenant_scope(user, None)
        # created_at может совпадать (например, seed одним INSERT) — id даёт
        # детерминированный тай-брейкер: порядок выдачи никогда не меняется
        rows = await db.execute(
            select(CoreReplicationSubscriptionModel).order_by(
                CoreReplicationSubscriptionModel.created_at,
                CoreReplicationSubscriptionModel.id,
            )
        )
        result: list[SubscriptionResponseSchema] = []
        for sub in rows.scalars().all():
            stats = await get_pair_stats(
                db, sub.aggregate_type, sub.target_domain, scope
            )
            result.append(
                SubscriptionResponseSchema(
                    id=sub.id,
                    source_domain=sub.source_domain,
                    aggregate_type=sub.aggregate_type,
                    target_domain=sub.target_domain,
                    target_table=sub.target_table,
                    is_active=sub.is_active,
                    created_at=sub.created_at,
                    updated_at=sub.updated_at,
                    handler_registered=(
                        (sub.target_domain, sub.aggregate_type) in HANDLER_CATALOG
                    ),
                    lagging_count=stats.lagging_count,
                    replica_count=stats.replica_count,
                )
            )
        return result

    async def get_subscription_options(
        self,
        db: AsyncSession,
    ) -> list[SubscriptionOptionSchema]:
        """Доступные для запуска пары: активные домен/doctype + обработчик кода.

        Уже существующие тройки подписок исключаются: уникальная тройка не может
        быть создана повторно, даже если подписка выключена.
        """
        domain_rows = await db.execute(
            select(DomainModel).where(DomainModel.is_active.is_(True))
        )
        active_domains = {row.name for row in domain_rows.scalars().all()}

        doctype_rows = await db.execute(
            select(DoctypeModel, DomainModel)
            .join(
                DomainModel,
                DoctypeModel.domain_id == DomainModel.id,
            )
            .where(
                DoctypeModel.is_active.is_(True),
                DomainModel.is_active.is_(True),
            )
        )
        doctypes_by_type: dict[str, tuple[DoctypeModel, DomainModel]] = {}
        for doctype, domain in doctype_rows.all():
            doctypes_by_type[doctype.doctype] = (doctype, domain)

        existing_rows = await db.execute(
            select(
                CoreReplicationSubscriptionModel.source_domain,
                CoreReplicationSubscriptionModel.aggregate_type,
                CoreReplicationSubscriptionModel.target_domain,
            )
        )
        existing_triples = {tuple(row) for row in existing_rows.all()}

        options: list[SubscriptionOptionSchema] = []
        for target_domain, aggregate_type in sorted(HANDLER_CATALOG):
            pair = doctypes_by_type.get(aggregate_type)
            if pair is None:
                continue
            doctype, source_domain = pair
            if source_domain.name not in active_domains:
                continue
            if target_domain not in active_domains:
                continue
            if (
                source_domain.name,
                aggregate_type,
                target_domain,
            ) in existing_triples:
                continue

            handler = HANDLER_CATALOG[(target_domain, aggregate_type)]
            options.append(
                SubscriptionOptionSchema(
                    source_domain=source_domain.name,
                    doctype_name=doctype.doctype_name,
                    aggregate_type=aggregate_type,
                    target_domain=target_domain,
                    target_table=handler.get_target_table(),
                    backfill_available=(
                        get_backfill_provider(aggregate_type) is not None
                    ),
                )
            )
        return options

    async def create_subscription(
        self,
        db: AsyncSession,
        *,
        data: SubscriptionCreateSchema,
        user: UserModel,
    ) -> tuple[SubscriptionResponseSchema, bool]:
        """Создать подписку → (схема, need_backfill). Вызывает sync_registry.

        Источник доступных пар общий с GET /subscription-options: активные
        домены и doctypes, обработчик из кода и отсутствие существующей тройки.
        Дубликат → 409; недоступная пара или чужая таблица → 422.
        """
        # уникальная тройка
        dup = (
            await db.execute(
                select(CoreReplicationSubscriptionModel).where(
                    CoreReplicationSubscriptionModel.source_domain
                    == data.source_domain,
                    CoreReplicationSubscriptionModel.aggregate_type
                    == data.aggregate_type,
                    CoreReplicationSubscriptionModel.target_domain
                    == data.target_domain,
                )
            )
        ).scalar_one_or_none()
        if dup is not None:
            raise ConflictError("Подписка для этой тройки уже существует")

        # aggregate_type должен быть в реестре doctypes
        dt = (
            await db.execute(
                select(DoctypeModel).where(DoctypeModel.doctype == data.aggregate_type)
            )
        ).scalar_one_or_none()
        if dt is None:
            raise ValueError(f"Неизвестный тип документа: {data.aggregate_type}")

        if not _TABLE_NAME_RE.match(data.target_table):
            raise ValueError(f"Некорректное имя таблицы реплики: {data.target_table}")

        options = await self.get_subscription_options(db)
        option = next(
            (
                item
                for item in options
                if item.source_domain == data.source_domain
                and item.aggregate_type == data.aggregate_type
                and item.target_domain == data.target_domain
            ),
            None,
        )
        if option is None:
            raise ValueError(
                "Пара недоступна для запуска репликации: проверьте активные "
                "домены, тип документа, обработчик и существующие подписки"
            )
        if data.target_table != option.target_table:
            raise ValueError(
                "Таблица реплики не соответствует обработчику: "
                f"ожидается {option.target_table}"
            )

        sub = CoreReplicationSubscriptionModel(
            source_domain=data.source_domain,
            aggregate_type=data.aggregate_type,
            target_domain=data.target_domain,
            target_table=data.target_table,
            is_active=True,
            created_by=user.id,
        )
        db.add(sub)
        await db.flush()

        await self._resync_registry(db)

        schema = SubscriptionResponseSchema(
            id=sub.id,
            source_domain=sub.source_domain,
            aggregate_type=sub.aggregate_type,
            target_domain=sub.target_domain,
            target_table=sub.target_table,
            is_active=sub.is_active,
            created_at=sub.created_at,
            updated_at=sub.updated_at,
            handler_registered=(
                (sub.target_domain, sub.aggregate_type) in HANDLER_CATALOG
            ),
        )
        return schema, data.backfill

    async def update_subscription(
        self,
        db: AsyncSession,
        *,
        sub_id: uuid.UUID,
        data: SubscriptionUpdateSchema,
    ) -> SubscriptionResponseSchema:
        """Вкл/выкл подписки. При выключении — удаление незавершённых задач пары.

        Строки реплики НЕ удаляются (в отличие от stop). Вызывает sync_registry.
        """
        sub = await db.get(CoreReplicationSubscriptionModel, sub_id)
        if sub is None:
            raise LookupError("Подписка не найдена")

        sub.is_active = data.is_active
        sub.updated_at = datetime.now(timezone.utc)

        if not data.is_active:
            # выключение — по тому же правилу: удалить незавершённые задачи пары
            # (строки реплики НЕ удаляются — в отличие от stop)
            await db.execute(
                delete(CoreReplicationTaskModel).where(
                    CoreReplicationTaskModel.aggregate_type == sub.aggregate_type,
                    CoreReplicationTaskModel.target_domain == sub.target_domain,
                    CoreReplicationTaskModel.status != "completed",
                )
            )

        await self._resync_registry(db)

        return SubscriptionResponseSchema(
            id=sub.id,
            source_domain=sub.source_domain,
            aggregate_type=sub.aggregate_type,
            target_domain=sub.target_domain,
            target_table=sub.target_table,
            is_active=sub.is_active,
            created_at=sub.created_at,
            updated_at=sub.updated_at,
            handler_registered=(
                (sub.target_domain, sub.aggregate_type) in HANDLER_CATALOG
            ),
        )

    async def stop_subscription(
        self,
        db: AsyncSession,
        *,
        sub_id: uuid.UUID,
    ) -> StopSubscriptionResponseSchema:
        """Выключить репликацию с удалением данных: FK-проверка → удаление строк
        реплики → удаление всех задач пары → деактивация. При FK-зависимостях —
        ConflictError (409), ничего не удаляет.
        """
        sub = await db.get(CoreReplicationSubscriptionModel, sub_id)
        if sub is None:
            raise LookupError("Подписка не найдена")

        table = sub.target_table
        if not _TABLE_NAME_RE.match(table):
            raise ValueError(f"Некорректное имя таблицы реплики: {table}")

        # FK-проверка: входящие ссылки других таблиц на реплику
        deps = await self._find_incoming_fks(db, table)
        if deps:
            raise ConflictError(
                "Невозможно остановить: есть входящие FK-ссылки на реплику",
                dependencies=deps,
            )

        # батч-удаление строк реплики (ctid-батчи)
        deleted_rows = 0
        while True:
            res = await db.execute(
                text(f"DELETE FROM public.{table} WHERE ctid IN ("
                     f"SELECT ctid FROM public.{table} LIMIT :batch)"),
                {"batch": _DELETE_BATCH},
            )
            n = int(getattr(res, "rowcount", 0))
            deleted_rows += n
            if n < _DELETE_BATCH:
                break

        # Все задачи пары: строки реплики удалены для всех tenant, а история
        # completed-задач больше не соответствует состоянию реплики.
        tasks_res = await db.execute(
            delete(CoreReplicationTaskModel).where(
                CoreReplicationTaskModel.aggregate_type == sub.aggregate_type,
                CoreReplicationTaskModel.target_domain == sub.target_domain,
            )
        )
        deleted_tasks = int(getattr(tasks_res, "rowcount", 0))

        # деактивация + синхронизация реестра
        sub.is_active = False
        sub.updated_at = datetime.now(timezone.utc)
        await self._resync_registry(db)

        return StopSubscriptionResponseSchema(
            deleted_rows=deleted_rows,
            deleted_tasks=deleted_tasks,
        )

    async def _find_incoming_fks(
        self,
        db: AsyncSession,
        table: str,
    ) -> list[dict[str, str]]:
        """Входящие FK-ссылки других таблиц на <table> (через pg_constraint).

        Возвращает список {dependent_table, constraint_name}. Пустой — можно удалять.
        """
        rows = await db.execute(
            text(
                "SELECT src.relname AS dependent_table, con.conname AS constraint_name "
                "FROM pg_constraint con "
                "JOIN pg_class ref ON ref.oid = con.confrelid "
                "JOIN pg_class src ON src.oid = con.conrelid "
                "JOIN pg_namespace nsp ON nsp.oid = ref.relnamespace "
                "WHERE nsp.nspname = 'public' AND ref.relname = :table "
                "AND con.contype = 'f' AND src.relname <> :table"
            ),
            {"table": table},
        )
        return [
            {"dependent_table": row.dependent_table, "constraint_name": row.constraint_name}
            for row in rows.all()
        ]

    async def _resync_registry(self, db: AsyncSession) -> None:
        """Пересинхронизировать рабочий реестр с активными подписками из БД."""
        rows = await db.execute(
            select(CoreReplicationSubscriptionModel).where(
                CoreReplicationSubscriptionModel.is_active.is_(True)
            )
        )
        pairs = {
            (row.target_domain, row.aggregate_type)
            for row in rows.scalars().all()
        }
        sync_registry(pairs)

    # ============================================================
    # Паузы
    # ============================================================

    async def list_pauses(
        self,
        db: AsyncSession,
        *,
        user: UserModel,
        tenant_id: uuid.UUID | None,
    ) -> list[PauseResponseSchema]:
        """Список пауз; админ — только свой tenant."""
        scope = _resolve_tenant_scope(user, tenant_id)
        stmt = select(CoreReplicationPauseModel)
        if scope is not None:
            stmt = stmt.where(CoreReplicationPauseModel.tenant_id == scope)
        rows = await db.execute(
            stmt.order_by(
                CoreReplicationPauseModel.paused_at.desc(),
                CoreReplicationPauseModel.id.desc(),
            )
        )
        return [PauseResponseSchema.model_validate(p) for p in rows.scalars().all()]

    async def create_pause(
        self,
        db: AsyncSession,
        *,
        data: PauseCreateSchema,
        user: UserModel,
    ) -> PauseResponseSchema:
        """Создать паузу. Админ — tenant из сессии; суперадмин — любой.

        Пауза без активной подписки пары → ConflictError (409). Дубликат → 409.
        """
        if _is_superuser(user):
            tenant_id = data.tenant_id
            if tenant_id is None:
                raise ValueError("Суперадмин обязан указать tenant_id паузы")
        else:
            # админ: tenant принудительно из сессии; чужой → 403
            if data.tenant_id is not None and data.tenant_id != user.tenant_id:
                raise PermissionError("Админ может ставить паузу только своему tenant")
            tenant_id = user.tenant_id

        # пауза действует только при активной подписке пары
        active_sub = (
            await db.execute(
                select(CoreReplicationSubscriptionModel).where(
                    CoreReplicationSubscriptionModel.aggregate_type
                    == data.aggregate_type,
                    CoreReplicationSubscriptionModel.target_domain
                    == data.target_domain,
                    CoreReplicationSubscriptionModel.is_active.is_(True),
                )
            )
        ).scalar_one_or_none()
        if active_sub is None:
            raise ConflictError(
                "Нет активной подписки для этой пары (тип документа, домен-получатель)"
            )

        dup = (
            await db.execute(
                select(CoreReplicationPauseModel).where(
                    CoreReplicationPauseModel.tenant_id == tenant_id,
                    CoreReplicationPauseModel.aggregate_type == data.aggregate_type,
                    CoreReplicationPauseModel.target_domain == data.target_domain,
                )
            )
        ).scalar_one_or_none()
        if dup is not None:
            raise ConflictError("Пауза для этого скоупа уже существует")

        pause = CoreReplicationPauseModel(
            tenant_id=tenant_id,
            aggregate_type=data.aggregate_type,
            target_domain=data.target_domain,
            paused_by=user.id,
            note=data.note,
        )
        db.add(pause)
        await db.flush()
        return PauseResponseSchema.model_validate(pause)

    async def delete_pause(
        self,
        db: AsyncSession,
        *,
        pause_id: uuid.UUID,
        user: UserModel,
    ) -> None:
        """Возобновление (удаление строки паузы). Админ — только свой tenant."""
        pause = await db.get(CoreReplicationPauseModel, pause_id)
        if pause is None:
            raise LookupError("Пауза не найдена")
        if not _is_superuser(user) and pause.tenant_id != user.tenant_id:
            raise PermissionError("Админ может возобновить только свою паузу")
        await db.delete(pause)
        await db.flush()

    # ============================================================
    # Догон
    # ============================================================

    async def catch_up(
        self,
        db: AsyncSession,
        *,
        data: CatchUpSchema,
        user: UserModel,
    ) -> CatchUpResponseSchema:
        """Сброс failed-задач скоупа в pending + diff-догон через run_backfill."""
        scope = _resolve_tenant_scope(user, data.tenant_id)

        # сброс failed → pending (attempts=0, last_error сохранён для разбора)
        reset_conds = [
            CoreReplicationTaskModel.aggregate_type == data.aggregate_type,
            CoreReplicationTaskModel.target_domain == data.target_domain,
            CoreReplicationTaskModel.status == "failed",
        ]
        if scope is not None:
            reset_conds.append(CoreReplicationTaskModel.tenant_id == scope)
        res = await db.execute(
            update(CoreReplicationTaskModel)
            .where(*reset_conds)
            .values(status="pending", attempts=0, next_retry_at=None)
        )
        reset_failed = int(getattr(res, "rowcount", 0))

        report = await run_backfill(
            db,
            data.aggregate_type,
            data.target_domain,
            scope,
        )
        return CatchUpResponseSchema(
            reset_failed=reset_failed,
            scanned=report.scanned,
            published=report.published,
            skipped=report.skipped,
        )


class ConflictError(Exception):
    """Конфликт (409): дубликат / FK-зависимость / пауза без подписки.

    dependencies — список зависимостей (для 409 при stop).
    """

    def __init__(self, message: str, dependencies: list[dict[str, str]] | None = None):
        super().__init__(message)
        self.dependencies = dependencies or []


# Синглтон (используется роутером)
admin_service = ReplicationAdminService()