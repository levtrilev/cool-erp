"""Догон (backfill) складов: inv_warehouses → sales.

Читает только таблицу складов своего домена (inventory) — изоляция доменов
соблюдена. Формат payload совпадает с WarehouseService._publish_event
(полный контракт §3.3).
"""
import uuid
from datetime import datetime
from typing import Any, AsyncIterator

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.events.backfill import register_backfill_provider
from app.modules.inventory.warehouses.models import InvWarehouseModel


class WarehousesBackfillProvider:
    """Поставщик активных строк-источников для inv_warehouses (домен inventory)."""

    source_domain: str = "inventory"

    @staticmethod
    def _build_payload(warehouse: InvWarehouseModel) -> dict[str, Any]:
        """Payload в формате WarehouseService._publish_event (§3.3 — все 5 полей)."""
        return {
            "id": str(warehouse.id),
            "name": warehouse.name,
            "description": warehouse.description,
            "tenant_id": str(warehouse.tenant_id),
            "section_id": str(warehouse.section_id),
            "author_id": str(warehouse.author_id),
            "or_tags": list(warehouse.or_tags or []),
            "and_tags": list(warehouse.and_tags or []),
            "is_deleted": False,
        }

    async def iter_rows(
        self,
        db: AsyncSession,
        tenant_id: uuid.UUID | None,
        batch: int,
    ) -> AsyncIterator[tuple[uuid.UUID, datetime, dict[str, Any]]]:
        """Постранично отдать активные склады (deleted_at IS NULL)."""
        offset = 0
        while True:
            stmt = select(InvWarehouseModel).where(
                InvWarehouseModel.deleted_at.is_(None)
            )
            if tenant_id is not None:
                stmt = stmt.where(InvWarehouseModel.tenant_id == tenant_id)
            stmt = stmt.order_by(InvWarehouseModel.id).offset(offset).limit(batch)
            result = await db.execute(stmt)
            rows = list(result.scalars().all())
            if not rows:
                break
            for warehouse in rows:
                yield (
                    warehouse.id,
                    warehouse.updated_at,
                    self._build_payload(warehouse),
                )
            offset += len(rows)
            if len(rows) < batch:
                break


warehouses_backfill_provider = WarehousesBackfillProvider()
register_backfill_provider("inv_warehouses", warehouses_backfill_provider)