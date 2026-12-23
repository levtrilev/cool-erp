"""Догон репликации (backfill): diff «исходник ↔ реплика» и публикация недостающего.

Используется командой catch-up из API администратора репликации (этап 4).
Публикация идёт через существующий outbox с тем же ordering_key, что и у живых
событий, поэтому строгий порядок внутри группы и идемпотентность сохраняются.

Изоляция доменов соблюдается: провайдер читает только таблицы своего домена
(источника), а состояние реплики берётся у обработчика домена-получателя
(get_replicated_state). Ядро (core) только оркестрирует через outbox.
"""
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any, AsyncIterator, Protocol

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.events.handlers import HANDLER_CATALOG, get_handler
from app.core.events.models import CoreReplicationTaskModel
from app.core.events.outbox import outbox


class BackfillProvider(Protocol):
    """Провайдер строк исходника для типа документа (домен-владелец).

    source_domain нужен для восстановления ordering_key живых событий
    ('<source_domain>:<aggregate_type>:<id>'), чтобы догон-событие попало
    в ту же группу упорядочивания.
    """

    source_domain: str

    def iter_rows(
        self,
        db: AsyncSession,
        tenant_id: uuid.UUID | None,
        batch: int,
    ) -> AsyncIterator[tuple[uuid.UUID, datetime, dict[str, Any]]]:
        """Построчно отдать (aggregate_id, updated_at, payload); updated_at — aware datetime."""
        ...


# Реестр провайдеров догона. Ключ: aggregate_type → BackfillProvider
_BACKFILL_PROVIDERS: dict[str, BackfillProvider] = {}


def register_backfill_provider(
    aggregate_type: str,
    provider: BackfillProvider,
) -> None:
    """Зарегистрировать провайдера догона для типа документа."""
    if aggregate_type in _BACKFILL_PROVIDERS:
        raise ValueError(
            f"Провайдер догона для {aggregate_type} уже зарегистрирован"
        )
    _BACKFILL_PROVIDERS[aggregate_type] = provider


def get_backfill_provider(aggregate_type: str) -> BackfillProvider | None:
    """Получить провайдера догона по типу документа."""
    return _BACKFILL_PROVIDERS.get(aggregate_type)


@dataclass
class BackfillReport:
    """Результат прогона догона."""

    aggregate_type: str
    target_domain: str
    tenant_id: uuid.UUID | None
    scanned: int = 0
    published: int = 0
    skipped: int = 0


async def run_backfill(
    db: AsyncSession,
    aggregate_type: str,
    target_domain: str,
    tenant_id: uuid.UUID | None = None,
) -> BackfillReport:
    """Догон: опубликовать недостающие/устаревшие документы пары через outbox.

    Diff: исходник (provider.iter_rows) ↔ реплика (handler.get_replicated_state).
    Публикуются только отсутствующие в реплике или устаревшие (replica_synced_at
    раньше updated_at исходника) И по которым нет незавершённой задачи этой
    пары: повторный «Догнать» не создаёт дублей задач на один документ
    (замечание пользователя 23.12.2026). event_type — '<aggregate_type>.snapshot',
    ordering_key — как у живых событий.

    Коммит — батчами по settings.REPLICATION_BACKFILL_BATCH (ограничение
    размера транзакции); репликатор подхватит события в обычном порядке
    (пауза для пары удерживается репликатором, а не здесь).
    """
    provider = get_backfill_provider(aggregate_type)
    if provider is None:
        raise ValueError(f"Нет провайдера догона для {aggregate_type}")

    handler = get_handler(target_domain, aggregate_type)
    if handler is None:
        raise ValueError(
            f"Нет обработчика репликации для ({target_domain}, {aggregate_type})"
        )
    replicated = await handler.get_replicated_state(db, tenant_id)

    # Документы с незавершённой задачей пары не публикуются повторно:
    # задача уже будет применена, новый snapshot создал бы дубль задачи.
    # Незавершённые: pending/waiting/processing/failed (в catch-up failed
    # сбрасывается в pending до вызова run_backfill).
    task_conds = [
        CoreReplicationTaskModel.aggregate_type == aggregate_type,
        CoreReplicationTaskModel.target_domain == target_domain,
        CoreReplicationTaskModel.status.in_(
            ["pending", "waiting", "processing", "failed"]
        ),
    ]
    if tenant_id is not None:
        task_conds.append(CoreReplicationTaskModel.tenant_id == tenant_id)
    task_rows = await db.execute(
        select(CoreReplicationTaskModel.payload).where(*task_conds)
    )
    in_flight_ids = {
        str(payload["id"])
        for payload in (row[0] for row in task_rows.all())
        if payload and payload.get("id")
    }

    report = BackfillReport(
        aggregate_type=aggregate_type,
        target_domain=target_domain,
        tenant_id=tenant_id,
    )
    batch_size = settings.REPLICATION_BACKFILL_BATCH
    since_commit = 0

    async for aggregate_id, updated_at, payload in provider.iter_rows(
        db, tenant_id, batch_size
    ):
        report.scanned += 1
        synced_at = replicated.get(aggregate_id)
        if synced_at is not None and synced_at >= updated_at:
            report.skipped += 1
            continue
        if str(aggregate_id) in in_flight_ids:
            report.skipped += 1
            continue

        await outbox.publish(
            db,
            event_type=f"{aggregate_type}.snapshot",
            source_domain=provider.source_domain,
            aggregate_type=aggregate_type,
            aggregate_id=aggregate_id,
            payload=payload,
            ordering_key=f"{provider.source_domain}:{aggregate_type}:{aggregate_id}",
        )
        report.published += 1
        since_commit += 1
        if since_commit >= batch_size:
            await db.commit()
            since_commit = 0

    if since_commit:
        await db.commit()

    return report


@dataclass
class PairStats:
    """Счётчики пары для строки подписки (read-only, без публикации событий).

    lagging_count — записи мастера, отсутствующие в реплике или устаревшие
    (то, что опубликует догон); None — нет провайдера догона для типа.
    replica_count — активные строки реплики в скоупе; None — нет обработчика.
    """

    lagging_count: int | None
    replica_count: int | None


async def get_pair_stats(
    db: AsyncSession,
    aggregate_type: str,
    target_domain: str,
    tenant_id: uuid.UUID | None = None,
) -> PairStats:
    """Счётчики пары без публикации: diff «исходник ↔ реплика» только считается.

    Отличается от run_backfill тем, что события не публикуются. Обработчик
    берётся из HANDLER_CATALOG (полный каталог), а не из рабочего реестра:
    статистика нужна и для выключенных подписок.
    """
    handler = HANDLER_CATALOG.get((target_domain, aggregate_type))
    if handler is None:
        return PairStats(lagging_count=None, replica_count=None)

    replicated = await handler.get_replicated_state(db, tenant_id)
    provider = get_backfill_provider(aggregate_type)
    if provider is None:
        return PairStats(lagging_count=None, replica_count=len(replicated))

    lagging = 0
    async for aggregate_id, updated_at, _payload in provider.iter_rows(
        db, tenant_id, settings.REPLICATION_BACKFILL_BATCH
    ):
        synced_at = replicated.get(aggregate_id)
        if synced_at is None or synced_at < updated_at:
            lagging += 1
    return PairStats(lagging_count=lagging, replica_count=len(replicated))