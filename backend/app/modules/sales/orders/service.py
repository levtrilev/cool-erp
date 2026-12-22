"""Сервис заказов продаж с публикацией событий репликации и аудитом."""

import copy
import uuid
import logging
from typing import Any, cast
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.access.schemas import UserProtocol
from app.core.audit import service as audit_service
from app.core.events.outbox import outbox
from app.modules.sales.orders.crud import crud_sales_order
from app.modules.sales.orders.exceptions import SalesOrderNotFoundError
from app.modules.sales.orders.models import SalesOrderModel
from app.modules.sales.orders.schemas import (
    SalesOrderCreateSchema,
    SalesOrderUpdateSchema,
)

logger = logging.getLogger(__name__)


class SalesOrderService:
    """Публичный сервис подмодуля orders домена sales."""

    async def create(
        self,
        db: AsyncSession,
        *,
        obj_in: SalesOrderCreateSchema,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> SalesOrderModel:
        """Создание заказа + событие репликации + аудит."""
        order = await crud_sales_order.create_for_user(
            db,
            obj_in=obj_in,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )

        # ✅ АУДИТ создания — в той же транзакции, до commit в роутере
        await audit_service.log_data_create(
            db,
            tenant_id=order.tenant_id,
            user_id=user.id,
            entity_type="sales_order",
            entity_id=order.id,
            entity_name=order.doc_number,
            changes=obj_in.model_dump(mode="json", exclude_unset=True),
        )

        await self._publish_event(db, "sales.order.created", order)
        return order

    async def update(
        self,
        db: AsyncSession,
        *,
        order_id: uuid.UUID,
        obj_in: SalesOrderUpdateSchema,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> SalesOrderModel:
        """Обновление заказа с блокировками, доступом и аудитом."""
        # ✅ 1. old_values ДО save_with_version — иначе diff пустой
        order_before = await crud_sales_order.get_for_user(
            db,
            order_id=order_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if order_before is None:
            raise SalesOrderNotFoundError("Заказ не найден")

        patch = obj_in.model_dump(exclude_unset=True)
        old_values: dict[str, object] = {}
        for field in patch:
            val = getattr(order_before, field, None)
            # ✅ Если это список (спецификация) — делаем глубокую копию
            if isinstance(val, list):
                val_list: list[Any] = cast(list[Any], val)
                old_values[field] = copy.deepcopy(val_list)
            else:
                old_values[field] = val

        # ✅ 2. Сохранение с проверкой версии/блокировки
        updated = await crud_sales_order.save_with_version(
            db,
            order_id=order_id,
            obj_in=obj_in,
            user=user,
            tenant_id=tenant_id,
            user_id=user.id,
            is_superadmin=is_superadmin,
        )

        # ✅ 3. Аудит обновления — в той же транзакции
        await audit_service.log_data_update(
            db,
            tenant_id=updated.tenant_id,
            user_id=user.id,
            entity_type="sales_order",
            entity_id=updated.id,
            entity_name=updated.doc_number,
            old_values=old_values,
            new_values=patch,
        )

        await self._publish_event(db, "sales.order.updated", updated)
        return updated

    async def delete(
        self,
        db: AsyncSession,
        *,
        order_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> SalesOrderModel:
        """Мягкое удаление с проверкой блокировки и снимком аудита."""
        # ✅ 1. Загружаем заказ один раз (для снимка)
        order_before = await crud_sales_order.get_for_user(
            db,
            order_id=order_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if order_before is None:
            raise SalesOrderNotFoundError("Заказ не найден")

        # ✅ 2. Удаление (проверка can_delete + блокировки внутри)
        deleted = await crud_sales_order.mark_deleted(
            db,
            order_id=order_id,
            user=user,
            tenant_id=tenant_id,
            user_id=user.id,
            is_superadmin=is_superadmin,
        )

        # ✅ 3. Формируем дополнительные данные для аудита (lines — связь)
        extra_changes = {
            "lines": {"old": order_before.lines, "new": ""}
        }

        # ✅ 4. Аудит удаления — снимок полей + extra_changes
        await audit_service.log_data_delete_snapshot(
            db,
            tenant_id=deleted.tenant_id,
            user_id=user.id,
            entity_type="sales_order",
            entity_id=deleted.id,
            entity_name=deleted.doc_number,
            obj=order_before,
            extra_changes=extra_changes,
        )

        # ✅ 5. Публикация события через _publish_event
        await self._publish_event(db, "sales.order.deleted", deleted, is_deleted=True)
        return deleted

    # ==================================================================
    # ПУБЛИКАЦИЯ СОБЫТИЙ ДЛЯ РЕПЛИКАЦИИ
    # ==================================================================
    async def _publish_event(
        self,
        db: AsyncSession,
        event_type: str,
        order: SalesOrderModel,
        *,
        is_deleted: bool = False,
    ) -> None:
        """Публикация события изменения заказа для репликации."""
        await outbox.publish(
            db,
            event_type=event_type,
            source_domain="sales",
            aggregate_type="sales_orders",
            aggregate_id=order.id,
            payload={
                "id": str(order.id),
                "doc_number": order.doc_number,
                "doc_date": str(order.doc_date) if order.doc_date else None,
                "doc_status": order.doc_status,
                "tenant_id": str(order.tenant_id),
                "section_id": str(order.section_id),
                "author_id": str(order.author_id),
                "or_tags": list(order.or_tags or []),
                "and_tags": list(order.and_tags or []),
                "is_deleted": is_deleted,
            },
            ordering_key=f"sales:sales_orders:{order.id}",
        )


sales_order_service = SalesOrderService()