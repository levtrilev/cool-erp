"""Обработчики репликации для домена inventory."""
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.events.handlers import register_handler
from app.modules.inventory.item_types_replica.models import (
    InvSalesItemTypeReplicaModel,
)


class SalesItemTypeReplicaHandler:
    """
    Обработчик репликации типов номенклатуры из домена sales в домен inventory.

    Регистрируется для пары:
      - target_domain = "inventory"
      - aggregate_type = "sales_item_types"

    Вызывается репликатором при обработке задач из
    core_replication_tasks для событий типа "sales.item_type.*".
    """

    def get_target_table(self) -> str:
        """Имя таблицы реплики в домене inventory."""
        return "inv_sales_item_types_replica"

    def get_target_domain(self) -> str:
        """Имя целевого домена."""
        return "inventory"

    async def apply(
        self,
        db: AsyncSession,
        payload: dict[str, Any],
        operation: str,
    ) -> None:
        """
        Применение изменения типа номенклатуры к реплике.

        Параметры:
            db: сессия БД
            payload: данные события (из поля `payload` в core_outbox)
            operation: "upsert" или "delete"

        Ожидаемый формат payload (SalesItemTypeService._publish_event):
            {
                "id": "<item_type_id>",
                "name": "<name>",
                # ✅ Контракт доступа (§3.3) — все 5 полей
                "tenant_id": "<tenant_id>",
                "section_id": "<section_id>",
                "author_id": "<author_id>",
                "or_tags": [...],
                "and_tags": [...],
                "is_deleted": false
            }
        """
        item_type_id = uuid.UUID(payload["id"])

        # Поиск существующей реплики
        stmt = select(InvSalesItemTypeReplicaModel).where(
            InvSalesItemTypeReplicaModel.item_type_id == item_type_id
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
            # Создаём новую запись реплики
            replica = InvSalesItemTypeReplicaModel(
                item_type_id=item_type_id,
                name=payload["name"],
                # ✅ Контракт доступа (§3.3) — все 5 полей
                tenant_id=uuid.UUID(payload["tenant_id"]),
                section_id=uuid.UUID(payload["section_id"]),
                author_id=uuid.UUID(payload["author_id"]),
                or_tags=payload.get("or_tags"),
                and_tags=payload.get("and_tags"),
            )
            db.add(replica)
        else:
            # Обновляем существующую запись реплики
            replica.name = payload["name"]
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
        """Карта item_type_id → replica_synced_at для активных реплик (is_deleted=False).

        Используется diff-догоном (core/events/backfill.py): строки, отсутствующие
        в карте или устаревшие относительно источника, перепубликуются.
        """
        stmt = select(
            InvSalesItemTypeReplicaModel.item_type_id,
            InvSalesItemTypeReplicaModel.replica_synced_at,
        ).where(InvSalesItemTypeReplicaModel.is_deleted == False)  # noqa: E712
        if tenant_id is not None:
            stmt = stmt.where(InvSalesItemTypeReplicaModel.tenant_id == tenant_id)
        result = await db.execute(stmt)
        return {row.item_type_id: row.replica_synced_at for row in result.all()}


# ✅ Регистрация при импорте модуля
# Репликатор найдёт этот обработчик при поиске подписчиков
# для событий с aggregate_type="sales_item_types"
register_handler(
    target_domain="inventory",
    aggregate_type="sales_item_types",
    handler=SalesItemTypeReplicaHandler(),
)