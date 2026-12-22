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

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.events.handlers import get_handler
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
    раньше updated_at исходника). event_type — '<aggregate_type>.snapshot',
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