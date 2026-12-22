"""Сервис складов с публикацией событий репликации и контролем доступа."""

import uuid
import logging
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import service as audit_service
from app.core.events.outbox import outbox
from app.modules.inventory.warehouses.crud import (
    crud_warehouse,
    WarehouseNotFoundError,  # ✅ импорт наверху
)
from app.modules.inventory.warehouses.models import InvWarehouseModel
from app.modules.inventory.warehouses.schemas import (
    InvWarehouseCreateSchema,
    InvWarehouseUpdateSchema,
)
from app.core.access.schemas import AccessResult, DocumentAccessView, UserProtocol
from app.core.access.service import AccessService

logger = logging.getLogger(__name__)


# №47v2 §2.1: приватный хелпер в точке вызова; приватное имя crud.py сюда не импортируется.
def _access_view(warehouse: InvWarehouseModel) -> DocumentAccessView:
    """Явный маппинг склада в контракт resolve_access (без Protocol и cast)."""
    return DocumentAccessView(
        id=warehouse.id,
        tenant_id=warehouse.tenant_id,
        section_id=warehouse.section_id,
        author_id=warehouse.author_id,
        or_tags=warehouse.or_tags,
        and_tags=warehouse.and_tags,
        doctype=warehouse.__tablename__,
    )


class WarehouseService:
    """Публичный сервис домена inventory."""

    async def create(
        self,
        db: AsyncSession,
        *,
        obj_in: InvWarehouseCreateSchema,
        user: UserProtocol,
        user_id: uuid.UUID,
        current_tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> InvWarehouseModel:
        """Создание склада + публикация события для репликации."""
        if not is_superadmin and obj_in.tenant_id != current_tenant_id:
            raise PermissionError("Нет доступа к другой организации")

        data_dict = obj_in.model_dump(exclude_unset=True)
        # ✅ author_id и created_by_user_id — из user
        data_dict["author_id"] = user.id
        data_dict["created_by_user_id"] = user.id

        warehouse = InvWarehouseModel(**data_dict)

        # ✅ КРИТИЧНО: Проверка права на создание через AccessService
        # Экземпляр новый, ещё не сохранён в БД (id=None).

        access_service = AccessService(db)
        access: AccessResult = await access_service.resolve_access(
            user, _access_view(warehouse)
        )

        if not access.visible or access.level < 2:
            raise PermissionError("Нет права на создание склада")

        db.add(warehouse)
        await db.flush()
        await db.refresh(warehouse)

        await self._publish_event(db, "inventory.warehouse.created", warehouse)
        return warehouse

    async def update(
        self,
        db: AsyncSession,
        *,
        warehouse_id: uuid.UUID,
        obj_in: InvWarehouseUpdateSchema,
        user: UserProtocol,
        user_id: uuid.UUID,
        current_tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> InvWarehouseModel:
        """Обновление склада с проверкой блокировок и контроля доступа."""
        updated = await crud_warehouse.save_with_version(
            db,
            warehouse_id=warehouse_id,
            obj_in=obj_in,
            user=user,
            tenant_id=current_tenant_id,
            user_id=user_id,
            is_superadmin=is_superadmin,
        )
        await self._publish_event(db, "inventory.warehouse.updated", updated)
        return updated

    async def delete(
        self,
        db: AsyncSession,
        *,
        warehouse_id: uuid.UUID,
        user: UserProtocol,
        user_id: uuid.UUID,
        current_tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> InvWarehouseModel:
        """Мягкое удаление склада с проверкой блокировки и контроля доступа."""
        # ✅ 1. Загружаем склад ДО удаления (для снимка аудита)
        warehouse_before = await crud_warehouse.get(db, id=warehouse_id)
        if warehouse_before is None:
            raise WarehouseNotFoundError("Склад не найден")

        # 2. Удаляем
        deleted = await crud_warehouse.mark_deleted(
            db,
            warehouse_id=warehouse_id,
            user=user,  # ✅ передача user для контроля доступа
            tenant_id=current_tenant_id,
            user_id=user_id,
            is_superadmin=is_superadmin,
        )

        # 3. Аудит внутри сервиса
        await audit_service.log_data_delete_snapshot(
            db,
            tenant_id=deleted.tenant_id,
            user_id=user_id,
            entity_type="warehouse",
            entity_id=deleted.id,
            entity_name=deleted.name,
            obj=warehouse_before,
        )

        # 4. Публикация события
        await self._publish_event(
            db, "inventory.warehouse.deleted", deleted, is_deleted=True
        )
        return deleted

    # ==================================================================
    # ПУБЛИКАЦИЯ СОБЫТИЙ ДЛЯ РЕПЛИКАЦИИ
    # ==================================================================
    async def _publish_event(
        self,
        db: AsyncSession,
        event_type: str,
        warehouse: InvWarehouseModel,
        *,
        is_deleted: bool = False,  # ✅ новый параметр
    ) -> None:
        """
        Публикация события изменения склада для репликации.

        ⚠️ КРИТИЧНО (ТЗ репликации §4.10.4):
        payload ОБЯЗАН содержать все 5 полей контракта доступа:
        tenant_id, section_id, author_id, or_tags, and_tags.
        """
        await outbox.publish(
            db,
            event_type=event_type,
            source_domain="inventory",
            aggregate_type="inv_warehouses",
            aggregate_id=warehouse.id,
            payload={
                # Бизнес-данные
                "id": str(warehouse.id),
                "name": warehouse.name,
                "description": warehouse.description,
                # ✅ КОНТРАКТ ДОСТУПА (§3.3) — все 5 полей обязательны
                "tenant_id": str(warehouse.tenant_id),
                "section_id": str(warehouse.section_id),
                "author_id": str(warehouse.author_id),
                "or_tags": list(warehouse.or_tags or []),
                "and_tags": list(warehouse.and_tags or []),
                "is_deleted": is_deleted,
            },
            ordering_key=f"inventory:inv_warehouses:{warehouse.id}",
        )


warehouse_service = WarehouseService()