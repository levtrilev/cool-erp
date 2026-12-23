# backend/app/modules/sales/item_types/service.py

import uuid
import logging
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.access.schemas import UserProtocol
from app.core.audit import service as audit_service
from app.core.events.outbox import outbox
from app.modules.sales.item_types.crud import crud_sales_item_type
from app.modules.sales.item_types.exceptions import SalesItemTypeNotFoundError
from app.modules.sales.item_types.models import SalesItemTypeModel
from app.modules.sales.item_types.schemas import (
    SalesItemTypeCreateSchema,
    SalesItemTypeUpdateSchema,
)

logger = logging.getLogger(__name__)


class SalesItemTypeService:
    """Публичный сервис домена sales для типов номенклатуры."""

    async def create(
        self,
        db: AsyncSession,
        *,
        obj_in: SalesItemTypeCreateSchema,
        user: UserProtocol,
        current_tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> SalesItemTypeModel:
        """Создание типа номенклатуры."""
        row = await crud_sales_item_type.create_for_user(
            db,
            obj_in=obj_in,
            user=user,
            tenant_id=current_tenant_id,
            is_superadmin=is_superadmin,
        )
        await self._publish_event(db, "sales.item_type.created", row)
        return row

    async def update(
        self,
        db: AsyncSession,
        *,
        item_type_id: uuid.UUID,
        obj_in: SalesItemTypeUpdateSchema,
        user: UserProtocol,
        user_id: uuid.UUID,
        current_tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> SalesItemTypeModel:
        """Обновление типа номенклатуры с внутренним аудитом."""
        row_before = await crud_sales_item_type.get_for_user(
            db,
            item_type_id=item_type_id,
            user=user,
            tenant_id=current_tenant_id,
            is_superadmin=is_superadmin,
        )
        if row_before is None:
            raise SalesItemTypeNotFoundError("Тип номенклатуры не найден")

        # ✅ old_values по patch (Pydantic v2, без model_fields)
        patch = obj_in.model_dump(exclude_unset=True)
        old_values: dict[str, Any] = {}
        for field in patch:
            old_values[field] = getattr(row_before, field, None)

        updated = await crud_sales_item_type.save_with_version(
            db,
            item_type_id=item_type_id,
            obj_in=obj_in,
            user=user,
            tenant_id=current_tenant_id,
            user_id=user_id,
            is_superadmin=is_superadmin,
        )

        await audit_service.log_data_update(
            db,
            tenant_id=updated.tenant_id,
            user_id=user_id,
            entity_type="sales_item_type",
            entity_id=updated.id,
            entity_name=updated.name,
            old_values=old_values,
            new_values=patch,
        )

        await self._publish_event(db, "sales.item_type.updated", updated)
        return updated

    async def delete(
        self,
        db: AsyncSession,
        *,
        item_type_id: uuid.UUID,
        user: UserProtocol,
        user_id: uuid.UUID,
        current_tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> SalesItemTypeModel:
        """Мягкое удаление с аудитом."""
        row_before = await crud_sales_item_type.get_for_user(
            db,
            item_type_id=item_type_id,
            user=user,
            tenant_id=current_tenant_id,
            is_superadmin=is_superadmin,
        )
        if row_before is None:
            raise SalesItemTypeNotFoundError("Тип номенклатуры не найден")

        deleted = await crud_sales_item_type.mark_deleted(
            db,
            item_type_id=item_type_id,
            user=user,
            tenant_id=current_tenant_id,
            user_id=user_id,
            is_superadmin=is_superadmin,
        )

        await audit_service.log_data_delete_snapshot(
            db,
            tenant_id=deleted.tenant_id,
            user_id=user_id,
            entity_type="sales_item_type",
            entity_id=deleted.id,
            entity_name=deleted.name,
            obj=row_before,
        )

        await self._publish_event(db, "sales.item_type.deleted", deleted, is_deleted=True)
        return deleted

    async def _publish_event(
        self,
        db: AsyncSession,
        event_type: str,
        row: SalesItemTypeModel,
        *,
        is_deleted: bool = False,
    ) -> None:
        """Публикация события для репликации (полный контракт доступа §4.10.4)."""
        await outbox.publish(
            db,
            event_type=event_type,
            source_domain="sales",
            aggregate_type="sales_item_type",
            aggregate_id=row.id,
            payload={
                "id": str(row.id),
                "name": row.name,
                # ✅ КОНТРАКТ ДОСТУПА — все 5 полей обязательны
                "tenant_id": str(row.tenant_id),
                "section_id": str(row.section_id),
                "author_id": str(row.author_id),
                "or_tags": list(row.or_tags or []),
                "and_tags": list(row.and_tags or []),
                "is_deleted": is_deleted,
            },
            ordering_key=f"sales:sales_item_type:{row.id}",
        )


sales_item_type_service = SalesItemTypeService()