"""Догон (backfill) типов номенклатуры: sales_item_types → inventory.

Читает только таблицу типов номенклатуры своего домена (sales) — изоляция
доменов соблюдена. Формат payload совпадает с
SalesItemTypeService._publish_event (полный контракт §3.3).
"""
import uuid
from datetime import datetime
from typing import Any, AsyncIterator

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.events.backfill import register_backfill_provider
from app.modules.sales.item_types.models import SalesItemTypeModel


class SalesItemTypeBackfillProvider:
    """Поставщик активных строк-источников для sales_item_types (домен sales)."""

    source_domain: str = "sales"

    @staticmethod
    def _build_payload(item_type: SalesItemTypeModel) -> dict[str, Any]:
        """Payload в формате SalesItemTypeService._publish_event (§3.3)."""
        return {
            "id": str(item_type.id),
            "name": item_type.name,
            "tenant_id": str(item_type.tenant_id),
            "section_id": str(item_type.section_id),
            "author_id": str(item_type.author_id),
            "or_tags": list(item_type.or_tags or []),
            "and_tags": list(item_type.and_tags or []),
            "is_deleted": False,
        }

    async def iter_rows(
        self,
        db: AsyncSession,
        tenant_id: uuid.UUID | None,
        batch: int,
    ) -> AsyncIterator[tuple[uuid.UUID, datetime, dict[str, Any]]]:
        """Постранично отдать активные типы номенклатуры (deleted_at IS NULL)."""
        offset = 0
        while True:
            stmt = select(SalesItemTypeModel).where(
                SalesItemTypeModel.deleted_at.is_(None)
            )
            if tenant_id is not None:
                stmt = stmt.where(SalesItemTypeModel.tenant_id == tenant_id)
            stmt = stmt.order_by(SalesItemTypeModel.id).offset(offset).limit(batch)
            result = await db.execute(stmt)
            rows = list(result.scalars().all())
            if not rows:
                break
            for item_type in rows:
                yield (item_type.id, item_type.updated_at, self._build_payload(item_type))
            offset += len(rows)
            if len(rows) < batch:
                break


sales_item_type_backfill_provider = SalesItemTypeBackfillProvider()
register_backfill_provider("sales_item_types", sales_item_type_backfill_provider)