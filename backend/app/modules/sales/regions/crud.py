"""CRUD для регионов с использованием AccessService (ТЗ §8.2).

✅ АРХИТЕКТУРНОЕ РЕШЕНИЕ:
Вся логика вычисления доступа делегирована AccessService:
- build_access_filter() — для списков (фильтрация на уровне SQL)
- resolve_access()      — для одного документа (полная проверка)

Это обеспечивает:
- Кросс-организационную видимость для раздела «Общий» (ТЗ §3.1.2.1, §4.3)
- Потолок уровня 1 для не-суперадмина в «Общем» (ТЗ §4.3.3)
- Тег-проверку (ТЗ §6)
- Проверку ролей и permissions (ТЗ §3.2, §3.4)

✅ Ревизия №18 (гайд п.32):
- _list_conditions — единый билдер условий для get_multi и get_position
- _apply_order — единый ORDER BY с tiebreaker model.id.asc()
- _before_predicate — предикат «строка строго раньше целевой», зеркалит _apply_order
- get_position — серверная позиция записи (GET /{region_id}/position)
- filter_updated_from/to — сравнение datetime напрямую (не func.date)
"""

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import Select, and_, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute
from sqlalchemy.sql.elements import ColumnElement

from app.core.access.schemas import (
    AccessResult,
    DocumentAccessView,
    UserProtocol,
)
from app.core.access.service import AccessService
from app.core.crud.base import CRUDBase
from app.core.doctypes.document_base import EDITING_LOCK_TIMEOUT_MINUTES
from app.core.schemas import SortOrder  # ✅ Ревизия №18: сортировка списка/позиции
from app.modules.sales.regions.exceptions import (
    RegionEditingLockedError,
    RegionNotFoundError,
    RegionVersionConflictError,
)
from app.modules.sales.regions.models import SalesRegionModel
from app.modules.sales.regions.schemas import (
    SalesRegionCreateSchema,
    SalesRegionSortField,  # ✅ Ревизия №18: whitelist колонок сортировки
    SalesRegionUpdateSchema,
)


def _access_view(region: SalesRegionModel) -> DocumentAccessView:
    """Явный маппинг региона в контракт resolve_access (без Protocol и cast)."""
    return DocumentAccessView(
        id=region.id,
        tenant_id=region.tenant_id,
        section_id=region.section_id,
        author_id=region.author_id,
        or_tags=region.or_tags,
        and_tags=region.and_tags,
        doctype=region.__tablename__,
    )


class CRUDRegion(
    CRUDBase[SalesRegionModel, SalesRegionCreateSchema, SalesRegionUpdateSchema]
):
    """CRUD для регионов с делегированием проверки доступа в AccessService."""

    # ==================================================================
    # ✅ РЕВИЗИЯ №18: ЕДИНЫЙ БИЛДЕР УСЛОВИЙ (гайд п.32)
    # ==================================================================

    async def _list_conditions(
        self,
        db: AsyncSession,
        *,
        user: UserProtocol,
        search: str | None = None,
        filter_updated_from: datetime | None = None,
        filter_updated_to: datetime | None = None,
    ) -> tuple[list[ColumnElement[bool]], ColumnElement[bool] | None]:
        """Единый билдер условий для get_multi и get_position (ревизия №18).

        Возвращает (conditions, access_filter). access_filter — для проверки
        видимости цели в get_position (None → у пользователя нет доступа).
        """
        model: type[SalesRegionModel] = self.model

        # ✅ Делегируем построение фильтра в AccessService
        access_service = AccessService(db)
        access_filter: ColumnElement[bool] | None = (
            await access_service.build_access_filter(user, model)
        )

        conditions: list[ColumnElement[bool]] = [model.deleted_at.is_(None)]
        if access_filter is not None:
            conditions.append(access_filter)

        # Поиск по бизнес-полям
        if search:
            pattern: str = f"%{search}%"
            conditions.append(
                or_(
                    model.name.ilike(pattern),
                    model.capital.ilike(pattern),
                    model.code.ilike(pattern),
                    model.area.ilike(pattern),
                )
            )

        # ✅ filter_updated_from/to — сравнение datetime напрямую, не func.date
        # (гайд п.7, п.32). Фронт шлёт startOfDay/endOfDay().toISOString() (UTC).
        if filter_updated_from is not None:
            conditions.append(model.updated_at >= filter_updated_from)
        if filter_updated_to is not None:
            conditions.append(model.updated_at <= filter_updated_to)

        return conditions, access_filter

    def _apply_order(
        self,
        stmt: Select[tuple[SalesRegionModel]],
        *,
        sort_by: SalesRegionSortField | None,
        sort_order: SortOrder,
    ) -> Select[tuple[SalesRegionModel]]:
        """Единый ORDER BY с tiebreaker model.id.asc() (ревизия №18, гайд п.32).

        Зеркалится в _before_predicate. NULLS LAST при ASC, NULLS FIRST при DESC.
        """
        model = self.model
        ascending = sort_order == SortOrder.ASC

        if sort_by == SalesRegionSortField.NAME:
            order = model.name.asc() if ascending else model.name.desc()
        elif sort_by == SalesRegionSortField.CAPITAL:
            order = (
                model.capital.asc().nullslast()
                if ascending
                else model.capital.desc().nullsfirst()
            )
        elif sort_by == SalesRegionSortField.CODE:
            order = (
                model.code.asc().nullslast()
                if ascending
                else model.code.desc().nullsfirst()
            )
        elif sort_by == SalesRegionSortField.AREA:
            order = (
                model.area.asc().nullslast()
                if ascending
                else model.area.desc().nullsfirst()
            )
        elif sort_by == SalesRegionSortField.UPDATED_AT:
            order = (
                model.updated_at.asc().nullslast()
                if ascending
                else model.updated_at.desc().nullsfirst()
            )
        else:
            # Дефолтная сортировка — по имени (как у автора)
            order = model.name.asc()

        # ✅ Tiebreaker — детерминированный порядок (ревизия №18)
        return stmt.order_by(order, model.id.asc())

    def _before_predicate(
        self,
        column: InstrumentedAttribute[object] | ColumnElement[object],
        value: object,
        *,
        desc: bool,
        target_id: uuid.UUID,
    ) -> ColumnElement[bool]:
        """Предикат «строка строго раньше целевой» — зеркалит _apply_order
        с учётом NULL и направления (ревизия №18, гайд п.32)."""
        model = self.model
        if desc:
            if value is None:
                return and_(column.is_(None), model.id < target_id)
            return or_(
                column.is_(None),
                column > value,
                and_(column == value, model.id < target_id),
            )
        if value is None:
            return or_(
                column.is_not(None),
                and_(column.is_(None), model.id < target_id),
            )
        return or_(column < value, and_(column == value, model.id < target_id))

    # ==================================================================
    # СПИСОК С ФИЛЬТРАЦИЕЙ ЧЕРЕЗ AccessService.build_access_filter
    # ==================================================================

    async def get_multi(
        self,
        db: AsyncSession,
        *,
        user: UserProtocol,
        skip: int = 0,
        limit: int = 100,
        search: str | None = None,
        sort_by: SalesRegionSortField | None = None,  # ✅ Ревизия №18
        sort_order: SortOrder = SortOrder.ASC,         # ✅ Ревизия №18
        filter_updated_from: datetime | None = None,   # ✅ Ревизия №18
        filter_updated_to: datetime | None = None,     # ✅ Ревизия №18
    ) -> tuple[list[SalesRegionModel], int]:
        """
        Список регионов с фильтрацией по полному алгоритму ТЗ §8.2.

        ✅ Использует AccessService.build_access_filter(), который:
        - ШАГ 1: Тенант ИЛИ платформенный раздел ИЛИ суперадмин
        - ШАГИ 2-4: Роли пользователя с разделами и permissions
        - ШАГИ 5-7: Тег-проверка на уровне SQL
        - НЕ применяет потолок уровня (это для одного документа)

        Фильтрация выполняется на уровне SQL (ТЗ §3.1.4).
        """
        model: type[SalesRegionModel] = self.model

        # ✅ Единый билдер условий (ревизия №18)
        conditions, access_filter = await self._list_conditions(
            db,
            user=user,
            search=search,
            filter_updated_from=filter_updated_from,
            filter_updated_to=filter_updated_to,
        )

        # Если фильтр None — у пользователя нет доступа ни к одному региону
        # (ТЗ §2.2: безопасность по умолчанию)
        if access_filter is None:
            return [], 0

        stmt: Select[tuple[SalesRegionModel]] = select(model).where(*conditions)
        count_stmt = (
            select(func.count())
            .select_from(model)
            .where(*conditions)
        )

        total: int = (await db.execute(count_stmt)).scalar_one() or 0

        # ✅ Единый ORDER BY с tiebreaker (ревизия №18)
        stmt = self._apply_order(stmt, sort_by=sort_by, sort_order=sort_order)

        stmt = stmt.offset(skip).limit(limit)
        items: list[SalesRegionModel] = list((await db.execute(stmt)).scalars().all())
        return items, total

    # ==================================================================
    # ✅ РЕВИЗИЯ №18: ПОЗИЦИЯ ЗАПИСИ (гайд п.32)
    # ==================================================================

    async def get_position(
        self,
        db: AsyncSession,
        *,
        region_id: uuid.UUID,
        user: UserProtocol,
        search: str | None = None,
        sort_by: SalesRegionSortField | None = None,
        sort_order: SortOrder = SortOrder.ASC,
        filter_updated_from: datetime | None = None,
        filter_updated_to: datetime | None = None,
    ) -> tuple[int | None, int]:
        """Позиция записи в том же наборе, что и список (ревизия №18).

        Возвращает (position, total):
        - position: 0-based индекс; None — запись видима, но вне фильтров.
        - total: размер отфильтрованного набора.

        Инвариант: позиция и список используют один билдер условий
        (_list_conditions) и один ORDER BY (_apply_order с tiebreaker).
        """
        model: type[SalesRegionModel] = self.model

        # ✅ access_filter → None → запись невидима (404)
        conditions, access_filter = await self._list_conditions(
            db,
            user=user,
            search=search,
            filter_updated_from=filter_updated_from,
            filter_updated_to=filter_updated_to,
        )
        if access_filter is None:
            raise RegionNotFoundError("Регион не найден")

        # ✅ target — видимость цели: id, deleted_at IS NULL, access_filter
        target_stmt = select(model).where(
            model.id == region_id,
            model.deleted_at.is_(None),
            access_filter,
        )
        target: SalesRegionModel | None = (await db.execute(target_stmt)).scalar_one_or_none()
        if target is None:
            raise RegionNotFoundError("Регион не найден")

        # ✅ total — COUNT по conditions
        total: int = (
            await db.execute(
                select(func.count()).select_from(model).where(*conditions)
            )
        ).scalar_one() or 0

        # ✅ Вхождение цели в отфильтрованный набор
        in_set_stmt = select(model.id).where(
            *conditions,
            model.id == region_id,
        )
        in_set = (await db.execute(in_set_stmt)).scalar_one_or_none()
        if in_set is None:
            return None, total

        # ✅ before — предикат «строка строго раньше целевой»
        # Ветка на поле; else — дефолтная сортировка (name ASC)
        before: ColumnElement[bool]
        if sort_by == SalesRegionSortField.NAME:
            before = self._before_predicate(
                model.name,
                target.name,
                desc=sort_order == SortOrder.DESC,
                target_id=target.id,
            )
        elif sort_by == SalesRegionSortField.CAPITAL:
            before = self._before_predicate(
                model.capital,
                target.capital,
                desc=sort_order == SortOrder.DESC,
                target_id=target.id,
            )
        elif sort_by == SalesRegionSortField.CODE:
            before = self._before_predicate(
                model.code,
                target.code,
                desc=sort_order == SortOrder.DESC,
                target_id=target.id,
            )
        elif sort_by == SalesRegionSortField.AREA:
            before = self._before_predicate(
                model.area,
                target.area,
                desc=sort_order == SortOrder.DESC,
                target_id=target.id,
            )
        elif sort_by == SalesRegionSortField.UPDATED_AT:
            before = self._before_predicate(
                model.updated_at,
                target.updated_at,
                desc=sort_order == SortOrder.DESC,
                target_id=target.id,
            )
        else:
            # Дефолтная сортировка — name ASC (как в _apply_order)
            before = self._before_predicate(
                model.name,
                target.name,
                desc=False,
                target_id=target.id,
            )

        # ✅ position — COUNT по conditions + before
        position: int = (
            await db.execute(
                select(func.count())
                .select_from(model)
                .where(*conditions, before)
            )
        ).scalar_one() or 0

        return position, total

    # ==================================================================
    # ОДИН ДОКУМЕНТ С ПОЛНОЙ ПРОВЕРКОЙ ЧЕРЕЗ AccessService.resolve_access
    # ==================================================================

    # async def get_for_user(
    #     self,
    #     db: AsyncSession,
    #     *,
    #     region_id: uuid.UUID,
    #     user: UserProtocol,
    # ) -> SalesRegionModel | None:
    #     """
    #     Получение одного региона с полной проверкой доступа.
    #
    #     ✅ Использует AccessService.resolve_access(), который выполняет
    #     все 9 шагов алгоритма ТЗ §8.2, включая:
    #     - Потолок уровня 1 для платформенного раздела (§4.3.3)
    #     - Тег-проверку (§6)
    #     - Делегирование (§11, когда будет реализовано)
    #
    #     Возвращает None, если документ не существует для пользователя
    #     (ТЗ §2.3, §2.6: запись не возвращается, не находится поиском).
    #     """
    #     model: type[SalesRegionModel] = self.model
    #
    #     # Загружаем регион
    #     stmt: Select[tuple[SalesRegionModel]] = (
    #         select(model)
    #         .where(
    #             model.id == region_id,
    #             model.deleted_at.is_(None),
    #         )
    #     )
    #     result = await db.execute(stmt)
    #     region = result.scalar_one_or_none()
    #
    #     if region is None:
    #         return None
    #
    #     # ✅ Делегируем проверку доступа в AccessService
    #     access_service = AccessService(db)
    #     access_result: AccessResult = await access_service.resolve_access(
    #         user, region
    #     )
    #
    #     # ТЗ §2.3: нет права на чтение ⇒ запись не существует
    #     if not access_result.visible:
    #         return None
    #
    #     return region

    async def get_for_user(
        self,
        db: AsyncSession,
        *,
        region_id: uuid.UUID,
        user: UserProtocol,
    ) -> SalesRegionModel | None:
        """
        Получение одного региона с полной проверкой доступа.

        ✅ Использует AccessService.resolve_access() с явным
        DocumentAccessView (без Protocol и cast).
        """
        model: type[SalesRegionModel] = self.model

        stmt: Select[tuple[SalesRegionModel]] = select(model).where(
            model.id == region_id,
            model.deleted_at.is_(None),
        )
        result = await db.execute(stmt)
        region = result.scalar_one_or_none()

        if region is None:
            return None

        access_service = AccessService(db)
        access_result: AccessResult = await access_service.resolve_access(
            user, _access_view(region)
        )

        # ТЗ §2.3: нет права на чтение ⇒ запись не существует
        if not access_result.visible:
            return None

        return region

    # ==================================================================
    # ПРОВЕРКА ПРАВА НА РЕДАКТИРОВАНИЕ (для роутера)
    # ==================================================================
    # async def check_edit_access(
    #     self,
    #     db: AsyncSession,
    #     *,
    #     region_id: uuid.UUID,
    #     user: UserProtocol,
    # ) -> AccessResult | None:
    #     """
    #     Проверка права на редактирование региона.
    #
    #     Возвращает AccessResult, если документ видим.
    #     Возвращает None, если документ не существует для пользователя.
    #
    #     Роутер использует access_result.level для определения
    #     возможности редактирования:
    #     - level >= ACCESS_LEVEL_AUTHOR (2) → может редактировать
    #     - level < ACCESS_LEVEL_AUTHOR → только чтение (ТЗ §5.4)
    #     """
    #     model: type[SalesRegionModel] = self.model
    #
    #     stmt: Select[tuple[SalesRegionModel]] = (
    #         select(model)
    #         .where(
    #             model.id == region_id,
    #             model.deleted_at.is_(None),
    #         )
    #     )
    #     result = await db.execute(stmt)
    #     region = result.scalar_one_or_none()
    #
    #     if region is None:
    #         return None
    #
    #     access_service = AccessService(db)
    #     return await access_service.resolve_access(user, region)

    async def check_edit_access(
        self,
        db: AsyncSession,
        *,
        region_id: uuid.UUID,
        user: UserProtocol,
    ) -> AccessResult | None:
        """Проверка права на редактирование региона."""
        model: type[SalesRegionModel] = self.model

        stmt: Select[tuple[SalesRegionModel]] = select(model).where(
            model.id == region_id,
            model.deleted_at.is_(None),
        )
        result = await db.execute(stmt)
        region = result.scalar_one_or_none()

        if region is None:
            return None

        access_service = AccessService(db)
        return await access_service.resolve_access(user, _access_view(region))

    # ==================================================================
    # ПРОВЕРКА ПРАВА НА СОЗДАНИЕ (level >= 2, ТЗ §5.4: «читатель не создаёт»)
    # ==================================================================
    async def check_create_access(
        self,
        db: AsyncSession,
        *,
        user: UserProtocol,
        obj_in: SalesRegionCreateSchema,
    ) -> AccessResult:
        """
        Проверка права на создание региона (level >= 2).

        Документ ещё не сохранён, id=None — допустимо (deviation 2,
        Правило №47 ред. 2). View собирается из obj_in + user.
        """
        view = DocumentAccessView(
            id=None,
            tenant_id=obj_in.tenant_id or user.tenant_id,
            section_id=obj_in.section_id,
            author_id=user.id,
            or_tags=obj_in.or_tags,
            and_tags=obj_in.and_tags,
            doctype="sales_regions",
        )
        access_service = AccessService(db)
        return await access_service.resolve_access(user, view)

    # ==================================================================
    # БЛОКИРОВКИ (Правило №40, часть 3-4) — без изменений
    # ==================================================================

    async def acquire_editing_lock(
        self,
        db: AsyncSession,
        *,
        region_id: uuid.UUID,
        user: UserProtocol,
    ) -> SalesRegionModel:
        """Атомарный захват блокировки с учётом таймаута."""
        model = self.model
        now = datetime.now(timezone.utc)
        cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES)

        # ✅ Правило №40, часть 3.2: РОВНО ДВА условия для захвата
        conditions: list[ColumnElement[bool]] = [
            model.id == region_id,
            model.deleted_at.is_(None),
            or_(
                model.editing_by_user_id.is_(None),  # ✅ свободно
                model.editing_since < cutoff,  # ✅ истекло
            ),
        ]

        stmt = (
            update(model)
            .where(*conditions)
            .values(editing_by_user_id=user.id, editing_since=now)
            .returning(model.id)
        )
        locked_id = (await db.execute(stmt)).scalar_one_or_none()

        if locked_id is None:
            region = await self.get_for_user(db, region_id=region_id, user=user)
            if region is None:
                raise RegionNotFoundError("Регион не найден")
            raise RegionEditingLockedError("Регион уже редактируется")

        region = await self.get_for_user(db, region_id=region_id, user=user)
        if region is None:
            raise RegionNotFoundError("Регион не найден")

        # ✅ Только flush в CRUD (Правило №40, часть 8.1)
        await db.flush()
        await db.refresh(region)
        return region

    async def release_editing_lock(
        self,
        db: AsyncSession,
        *,
        region_id: uuid.UUID,
        user: UserProtocol,
    ) -> SalesRegionModel:
        """Освобождение блокировки владельцем или суперадмином."""
        region = await self.get_for_user(db, region_id=region_id, user=user)
        if region is None:
            raise RegionNotFoundError("Регион не найден")

        # ✅ Правило №40, часть 4.1: освободить может только владелец
        if (
            not user.is_superadmin
            and region.editing_by_user_id is not None
            and region.editing_by_user_id != user.id
        ):
            raise RegionEditingLockedError(
                "Блокировка принадлежит другому пользователю"
            )

        region.editing_by_user_id = None
        region.editing_since = None

        await db.flush()
        await db.refresh(region)
        return region

    # ==================================================================
    # СОХРАНЕНИЕ С ВЕРСИЕЙ (Правило №40, часть 5) — без изменений
    # ==================================================================

    async def save_with_version(
        self,
        db: AsyncSession,
        *,
        region_id: uuid.UUID,
        obj_in: SalesRegionUpdateSchema,
        user: UserProtocol,
    ) -> SalesRegionModel:
        """Сохранение с проверкой обеих блокировок."""
        model = self.model
        region = await self.get_for_user(db, region_id=region_id, user=user)
        if region is None:
            raise RegionNotFoundError("Регион не найден")

        # ✅ Правило №40, часть 5.2: ЖЁСТКАЯ проверка пессимистической блокировки
        if (
            region.editing_by_user_id is not None
            and region.editing_by_user_id != user.id
            and not user.is_superadmin
        ):
            now = datetime.now(timezone.utc)
            cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES)
            if region.editing_since is None or region.editing_since > cutoff:
                raise RegionEditingLockedError(
                    "Регион заблокирован другим пользователем для редактирования"
                )

        # ✅ Атомарный UPDATE с оптимистической блокировкой
        values: dict[str, Any] = obj_in.model_dump(
            exclude_unset=True, exclude={"version"}
        )
        values["version"] = model.version + 1
        values["updated_at"] = func.now()
        values["updated_by_user_id"] = user.id
        # После сохранения блокировка освобождается
        values["editing_by_user_id"] = None
        values["editing_since"] = None

        conditions: list[ColumnElement[bool]] = [
            model.id == region_id,
            model.version == obj_in.version,  # ✅ оптимистическая блокировка
            model.deleted_at.is_(None),
        ]

        stmt = update(model).where(*conditions).values(**values).returning(model.id)
        updated_id = (await db.execute(stmt)).scalar_one_or_none()

        if updated_id is None:
            raise RegionVersionConflictError(
                "Регион изменён другим пользователем. Обновите данные."
            )

        await db.flush()
        await db.refresh(region)
        return region

    # ==================================================================
    # МЯГКОЕ УДАЛЕНИЕ (Правило №40, часть 6) — без изменений
    # ==================================================================

    async def mark_deleted(
        self,
        db: AsyncSession,
        *,
        region_id: uuid.UUID,
        user: UserProtocol,
    ) -> SalesRegionModel:
        """Мягкое удаление с проверкой блокировки."""
        region = await self.get_for_user(db, region_id=region_id, user=user)
        if region is None:
            raise RegionNotFoundError("Регион не найден")

        # ✅ Правило №40, часть 6.1: проверка блокировки перед удалением
        if (
            region.editing_by_user_id is not None
            and region.editing_by_user_id != user.id
            and not user.is_superadmin
        ):
            now = datetime.now(timezone.utc)
            cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES)
            if region.editing_since is None or region.editing_since > cutoff:
                raise RegionEditingLockedError(
                    "Регион заблокирован другим пользователем и не может быть удалён"
                )

        region.deleted_at = datetime.now(timezone.utc)
        region.deleted_by_user_id = user.id
        region.updated_by_user_id = user.id
        region.editing_by_user_id = None
        region.editing_since = None
        region.version = region.version + 1

        await db.flush()
        await db.refresh(region)
        return region


crud_region = CRUDRegion(SalesRegionModel)