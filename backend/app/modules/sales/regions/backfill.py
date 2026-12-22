"""Догон (backfill) регионов: sales_regions → business_partners.

Читает только таблицу регионов своего домена (sales) — изоляция доменов
соблюдена. Формат payload совпадает с RegionService._publish_event
(полный контракт §3.3).
"""
import uuid
from datetime import datetime
from typing import Any, AsyncIterator

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.events.backfill import register_backfill_provider
from app.modules.sales.regions.models import SalesRegionModel


class RegionsBackfillProvider:
    """Поставщик активных строк-источников для sales_regions (домен sales)."""

    source_domain: str = "sales"

    @staticmethod
    def _build_payload(region: SalesRegionModel) -> dict[str, Any]:
        """Payload в формате RegionService._publish_event (§3.3 — все 5 полей)."""
        return {
            "id": str(region.id),
            "name": region.name,
            "capital": region.capital,
            "code": region.code,
            "area": region.area,
            "tenant_id": str(region.tenant_id),
            "section_id": str(region.section_id),
            "author_id": str(region.author_id),
            "or_tags": list(region.or_tags or []),
            "and_tags": list(region.and_tags or []),
            "is_deleted": False,
        }

    async def iter_rows(
        self,
        db: AsyncSession,
        tenant_id: uuid.UUID | None,
        batch: int,
    ) -> AsyncIterator[tuple[uuid.UUID, datetime, dict[str, Any]]]:
        """Постранично отдать активные регионы (deleted_at IS NULL)."""
        offset = 0
        while True:
            stmt = select(SalesRegionModel).where(
                SalesRegionModel.deleted_at.is_(None)
            )
            if tenant_id is not None:
                stmt = stmt.where(SalesRegionModel.tenant_id == tenant_id)
            stmt = stmt.order_by(SalesRegionModel.id).offset(offset).limit(batch)
            result = await db.execute(stmt)
            rows = list(result.scalars().all())
            if not rows:
                break
            for region in rows:
                yield (region.id, region.updated_at, self._build_payload(region))
            offset += len(rows)
            if len(rows) < batch:
                break


regions_backfill_provider = RegionsBackfillProvider()
register_backfill_provider("sales_regions", regions_backfill_provider)