"""Обработчики репликации для домена sales."""
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.events.handlers import register_handler
from app.modules.sales.warehouses_replica.models import SalesInvWarehousesReplicaModel


class InvWarehousesReplicaHandler:
    """
    Обработчик репликации складов из домена inventory.
    Регистрируется для (target_domain='sales', aggregate_type='inv_warehouses').
    """

    def get_target_table(self) -> str:
        return "sales_inv_warehouses_replica"

    def get_target_domain(self) -> str:
        return "sales"

    async def apply(
        self,
        db: AsyncSession,
        payload: dict[str, Any],
        operation: str,
    ) -> None:
        """
        Применение изменения склада к реплике.

        Ожидаемый формат payload (WarehouseService._publish_event):
            {
                "id": "<warehouse_id>",
                "name": "<name>",
                "description": "<description | null>",
                # ✅ Контракт доступа (§3.3) — все 5 полей
                "tenant_id": "<tenant_id>",
                "section_id": "<section_id>",
                "author_id": "<author_id>",
                "or_tags": [...],
                "and_tags": [...],
                "is_deleted": false
            }
        """
        warehouse_id = uuid.UUID(payload["id"])

        stmt = select(SalesInvWarehousesReplicaModel).where(
            SalesInvWarehousesReplicaModel.warehouse_id == warehouse_id
        )
        result = await db.execute(stmt)
        replica = result.scalar_one_or_none()

        if operation == "delete":
            # ✅ Мягкое удаление реплики
            if replica is not None:
                replica.is_deleted = True
                replica.replica_version += 1
                replica.replica_synced_at = datetime.now(timezone.utc)
            return

        # ✅ Upsert реплики с полным контрактом доступа
        # UUID-поля приводятся к uuid.UUID на границе payload→модель
        # (payload приходит из JSONB outbox и содержит строки)
        if replica is None:
            replica = SalesInvWarehousesReplicaModel(
                warehouse_id=warehouse_id,
                name=payload["name"],
                description=payload.get("description"),
                # ✅ Контракт доступа (§3.3) — все 5 полей
                tenant_id=uuid.UUID(payload["tenant_id"]),
                section_id=uuid.UUID(payload["section_id"]),
                author_id=uuid.UUID(payload["author_id"]),
                or_tags=payload.get("or_tags"),
                and_tags=payload.get("and_tags"),
            )
            db.add(replica)
        else:
            replica.name = payload["name"]
            replica.description = payload.get("description")
            # ✅ Контракт доступа обновляется при каждом событии
            replica.tenant_id = uuid.UUID(payload["tenant_id"])
            replica.section_id = uuid.UUID(payload["section_id"])
            replica.author_id = uuid.UUID(payload["author_id"])
            replica.or_tags = payload.get("or_tags")
            replica.and_tags = payload.get("and_tags")
            replica.is_deleted = payload.get("is_deleted", False)
            replica.replica_version += 1
            replica.replica_synced_at = datetime.now(timezone.utc)

    async def get_replicated_state(
        self,
        db: AsyncSession,
        tenant_id: uuid.UUID | None,
    ) -> dict[uuid.UUID, datetime]:
        """Карта warehouse_id → replica_synced_at для активных реплик (is_deleted=False)."""
        stmt = select(
            SalesInvWarehousesReplicaModel.warehouse_id,
            SalesInvWarehousesReplicaModel.replica_synced_at,
        ).where(SalesInvWarehousesReplicaModel.is_deleted == False)  # noqa: E712
        if tenant_id is not None:
            stmt = stmt.where(SalesInvWarehousesReplicaModel.tenant_id == tenant_id)
        result = await db.execute(stmt)
        return {row.warehouse_id: row.replica_synced_at for row in result.all()}


# ✅ Регистрация при импорте модуля (импорт выполняется в main.py)
register_handler(
    target_domain="sales",
    aggregate_type="inv_warehouses",
    handler=InvWarehousesReplicaHandler(),
)