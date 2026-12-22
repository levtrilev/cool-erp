"""Догон (backfill) товаров: sales_goods → inventory.

Читает только таблицу товаров своего домена (sales) — изоляция доменов
соблюдена. Формат payload совпадает с GoodsService._publish_event
(полный контракт §3.3).
"""
import uuid
from datetime import datetime
from typing import Any, AsyncIterator

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.events.backfill import register_backfill_provider
from app.modules.sales.goods.models import SalesGoodsModel


class GoodsBackfillProvider:
    """Поставщик активных строк-источников для sales_goods (домен sales)."""

    source_domain: str = "sales"

    @staticmethod
    def _build_payload(goods: SalesGoodsModel) -> dict[str, Any]:
        """Payload в формате GoodsService._publish_event (§3.3 — все 5 полей)."""
        return {
            "id": str(goods.id),
            "name": goods.name,
            "description": goods.description,
            "tenant_id": str(goods.tenant_id),
            "section_id": str(goods.section_id),
            "author_id": str(goods.author_id),
            "or_tags": list(goods.or_tags or []),
            "and_tags": list(goods.and_tags or []),
            "is_deleted": False,
        }

    async def iter_rows(
        self,
        db: AsyncSession,
        tenant_id: uuid.UUID | None,
        batch: int,
    ) -> AsyncIterator[tuple[uuid.UUID, datetime, dict[str, Any]]]:
        """Постранично отдать активные товары (deleted_at IS NULL)."""
        offset = 0
        while True:
            stmt = select(SalesGoodsModel).where(
                SalesGoodsModel.deleted_at.is_(None)
            )
            if tenant_id is not None:
                stmt = stmt.where(SalesGoodsModel.tenant_id == tenant_id)
            stmt = stmt.order_by(SalesGoodsModel.id).offset(offset).limit(batch)
            result = await db.execute(stmt)
            rows = list(result.scalars().all())
            if not rows:
                break
            for goods in rows:
                yield (goods.id, goods.updated_at, self._build_payload(goods))
            offset += len(rows)
            if len(rows) < batch:
                break


goods_backfill_provider = GoodsBackfillProvider()
register_backfill_provider("sales_goods", goods_backfill_provider)