"""
Роутер заказов продаж.

8 эндпоинтов (Правило №40, часть 7.1 + ревизия №18):
  GET    /sales-orders/                       — список (сортировка + фильтры)
  GET    /sales-orders/{order_id}/position    — позиция записи (ревизия №18)
  GET    /sales-orders/{order_id}             — одна запись
  POST   /sales-orders/                       — создание
  PUT    /sales-orders/{order_id}             — сохранение (409/423)
  DELETE /sales-orders/{order_id}             — мягкое удаление
  POST   /sales-orders/{order_id}/lock        — захват блокировки
  DELETE /sales-orders/{order_id}/lock        — освобождение блокировки

⚠️ Порядок роутов: /{order_id}/position ДО /{order_id}.
"""
import logging
import uuid
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import cast as typing_cast

from fastapi import APIRouter, HTTPException, status

from app.core.access.schemas import UserProtocol
from app.core.auth.dependencies import CurrentUser, DBSession
from app.core.schemas import ApiResponse, PaginatedResponse, SortOrder
from app.modules.sales.orders.crud import crud_sales_order
from app.modules.sales.orders.exceptions import (
    DeliveryMethodInvalidError,
    SalesOrderAccessDeniedError,
    SalesOrderEditingLockedError,
    SalesOrderNotFoundError,
    SalesOrderPermissionError,
    SalesOrderVersionConflictError,
    SectionNotInTenantError,
)
from app.modules.sales.orders.schemas import (
    SalesOrderCreateSchema,
    SalesOrderPositionResponseSchema,
    SalesOrderResponseSchema,
    SalesOrderSortField,
    SalesOrderUpdateSchema,
)
from app.modules.sales.orders.service import sales_order_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/sales-orders", tags=["sales-orders"])


def _parse_amount_filter(value: str | None) -> Decimal | None:
    """
    Разбор числового фильтра суммы.
    Запятая принимается как десятичный разделитель (ru-RU ввод).
    Некорректное значение отклоняется явно (400), а не игнорируется:
    молчаливое игнорирование скрыло бы ошибку ввода от пользователя.
    """
    if value is None or value.strip() == "":
        return None
    normalized = value.strip().replace(",", ".")
    try:
        return Decimal(normalized)
    except InvalidOperation as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Некорректное числовое значение фильтра суммы",
        ) from exc


# ==================================================================
# СПИСОК
# ==================================================================
@router.get(
    "/",
    response_model=ApiResponse[PaginatedResponse[SalesOrderResponseSchema]],
    operation_id="getSalesOrdersSalesOrdersGet",
)
async def get_sales_orders(
    current_session: CurrentUser,
    db: DBSession,
    skip: int = 0,
    limit: int = 15,
    search: str | None = None,
    sort_by: SalesOrderSortField | None = None,
    sort_order: SortOrder = SortOrder.ASC,
    filter_doc_number: str | None = None,
    filter_doc_date: datetime | None = None,
    filter_customer_name: str | None = None,
    filter_supplier_name: str | None = None,
    filter_doc_status: str | None = None,
    filter_updated_at: date | None = None,
    filter_total_amount: str | None = None,
    filter_customer_id: uuid.UUID | None = None,
    filter_supplier_id: uuid.UUID | None = None,
    filter_manager_id: uuid.UUID | None = None,
    filter_delivery_due_date_from: datetime | None = None,
    filter_delivery_due_date_to: datetime | None = None,
    filter_delivery_due_date: datetime | None = None,
    filter_doc_date_from: date | None = None,
    filter_doc_date_to: date | None = None,
) -> ApiResponse[PaginatedResponse[SalesOrderResponseSchema]]:
    """Список заказов с контролем доступа, сортировкой и фильтрацией."""
    items, total = await crud_sales_order.get_multi(
        db,
        user=typing_cast(UserProtocol, current_session),
        tenant_id=current_session.tenant_id,
        is_superadmin=bool(current_session.is_superadmin),
        skip=skip,
        limit=limit,
        search=search,
        sort_by=sort_by,
        sort_order=sort_order,
        filter_doc_number=filter_doc_number,
        filter_doc_date=filter_doc_date,
        filter_customer_name=filter_customer_name,
        filter_supplier_name=filter_supplier_name,
        filter_doc_status=filter_doc_status,
        filter_updated_at=filter_updated_at,
        filter_total_amount=_parse_amount_filter(filter_total_amount),
        filter_customer_id=filter_customer_id,
        filter_supplier_id=filter_supplier_id,
        filter_manager_id=filter_manager_id,
        filter_delivery_due_date_from=filter_delivery_due_date_from,
        filter_delivery_due_date_to=filter_delivery_due_date_to,
        filter_delivery_due_date=filter_delivery_due_date,
        filter_doc_date_from=filter_doc_date_from,
        filter_doc_date_to=filter_doc_date_to,
    )
    paginated = PaginatedResponse[SalesOrderResponseSchema](
        items=[SalesOrderResponseSchema.model_validate(item) for item in items],
        total=total,
        page=(skip // limit) + 1 if limit > 0 else 1,
        size=limit,
    )
    return ApiResponse(
        success=True,
        message="Заказы получены",
        data=paginated,
    )


# ==================================================================
# ✅ РЕВИЗИЯ №18: ПОЗИЦИЯ ЗАПИСИ В ТОМ ЖЕ НАБОРЕ, ЧТО И СПИСОК
# ⚠️ Порядок роутов: /{order_id}/position ДО /{order_id}
# ==================================================================
@router.get(
    "/{order_id}/position",
    response_model=ApiResponse[SalesOrderPositionResponseSchema],
    operation_id="getSalesOrderPositionSalesOrdersOrderIdPositionGet",
)
async def get_sales_order_position(
    order_id: uuid.UUID,
    current_session: CurrentUser,
    db: DBSession,
    search: str | None = None,
    sort_by: SalesOrderSortField | None = None,
    sort_order: SortOrder = SortOrder.ASC,
    filter_doc_number: str | None = None,
    filter_doc_date: datetime | None = None,
    filter_customer_name: str | None = None,
    filter_supplier_name: str | None = None,
    filter_doc_status: str | None = None,
    filter_updated_at: date | None = None,
    filter_total_amount: str | None = None,
    filter_customer_id: uuid.UUID | None = None,
    filter_supplier_id: uuid.UUID | None = None,
    filter_manager_id: uuid.UUID | None = None,
    filter_delivery_due_date_from: datetime | None = None,
    filter_delivery_due_date_to: datetime | None = None,
    filter_delivery_due_date: datetime | None = None,
    filter_doc_date_from: date | None = None,
    filter_doc_date_to: date | None = None,
) -> ApiResponse[SalesOrderPositionResponseSchema]:
    """Позиция записи для умной навигации (ревизия №18). Read-only."""
    try:
        position, total = await crud_sales_order.get_position(
            db,
            order_id=order_id,
            user=typing_cast(UserProtocol, current_session),
            tenant_id=current_session.tenant_id,
            is_superadmin=bool(current_session.is_superadmin),
            search=search,
            sort_by=sort_by,
            sort_order=sort_order,
            filter_doc_number=filter_doc_number,
            filter_doc_date=filter_doc_date,
            filter_customer_name=filter_customer_name,
            filter_supplier_name=filter_supplier_name,
            filter_doc_status=filter_doc_status,
            filter_updated_at=filter_updated_at,
            filter_total_amount=_parse_amount_filter(filter_total_amount),
            filter_customer_id=filter_customer_id,
            filter_supplier_id=filter_supplier_id,
            filter_manager_id=filter_manager_id,
            filter_delivery_due_date_from=filter_delivery_due_date_from,
            filter_delivery_due_date_to=filter_delivery_due_date_to,
            filter_delivery_due_date=filter_delivery_due_date,
            filter_doc_date_from=filter_doc_date_from,
            filter_doc_date_to=filter_doc_date_to,
        )
    except SalesOrderNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    return ApiResponse(
        success=True,
        message="Позиция получена",
        data=SalesOrderPositionResponseSchema(position=position, total=total),
    )


# ==================================================================
# ОДНА ЗАПИСЬ
# ==================================================================
@router.get(
    "/{order_id}",
    operation_id="getSalesOrderSalesOrdersOrderIdGet",
    response_model=ApiResponse[SalesOrderResponseSchema],
)
async def get_sales_order(
    order_id: uuid.UUID,
    current_session: CurrentUser,
    db: DBSession,
) -> ApiResponse[SalesOrderResponseSchema]:
    """Один заказ с проверкой доступа через AccessService."""
    order = await crud_sales_order.get_for_user(
        db,
        order_id=order_id,
        user=typing_cast(UserProtocol, current_session),
        tenant_id=current_session.tenant_id,
        is_superadmin=bool(current_session.is_superadmin),
    )
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Заказ не найден"
        )
    return ApiResponse(
        success=True,
        message="Заказ получен",
        data=SalesOrderResponseSchema.model_validate(order),
    )


# ==================================================================
# СОЗДАНИЕ (через сервис, аудит внутри)
# ==================================================================
@router.post(
    "/",
    response_model=ApiResponse[SalesOrderResponseSchema],
    status_code=status.HTTP_201_CREATED,
    operation_id="createSalesOrderSalesOrdersPost",
)
async def create_sales_order(
    obj_in: SalesOrderCreateSchema,
    current_session: CurrentUser,
    db: DBSession,
) -> ApiResponse[SalesOrderResponseSchema]:
    """Создание заказа со строками спецификации + аудит в сервисе."""
    try:
        order = await sales_order_service.create(
            db,
            obj_in=obj_in,
            user=typing_cast(UserProtocol, current_session),
            tenant_id=current_session.tenant_id,
            is_superadmin=bool(current_session.is_superadmin),
        )
    except SectionNotInTenantError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc
    except DeliveryMethodInvalidError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc
    except SalesOrderPermissionError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)
        ) from exc
    except Exception as exc:
        await db.rollback()
        logger.error("Ошибка создания заказа: %s", str(exc), exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка создания заказа",
        ) from exc

    # ✅ Правило №40, часть 8.1: commit в роутере
    await db.commit()
    await db.refresh(order)
    return ApiResponse(
        success=True,
        message="Заказ создан",
        data=SalesOrderResponseSchema.model_validate(order),
    )


# ==================================================================
# ОБНОВЛЕНИЕ (через сервис, аудит внутри)
# ==================================================================
@router.put(
    "/{order_id}",
    operation_id="updateSalesOrderSalesOrdersOrderIdPut",
    response_model=ApiResponse[SalesOrderResponseSchema],
)
async def update_sales_order(
    order_id: uuid.UUID,
    obj_in: SalesOrderUpdateSchema,
    current_session: CurrentUser,
    db: DBSession,
) -> ApiResponse[SalesOrderResponseSchema]:
    """Сохранение с проверкой доступа, версии (409) и блокировки (423) + аудит."""
    try:
        order = await sales_order_service.update(
            db,
            order_id=order_id,
            obj_in=obj_in,
            user=typing_cast(UserProtocol, current_session),
            tenant_id=current_session.tenant_id,
            is_superadmin=bool(current_session.is_superadmin),
        )
    except SalesOrderNotFoundError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except SalesOrderVersionConflictError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=str(exc)
        ) from exc
    except SalesOrderEditingLockedError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED, detail=str(exc)
        ) from exc
    except SalesOrderAccessDeniedError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)
        ) from exc
    except SalesOrderPermissionError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)
        ) from exc
    except SectionNotInTenantError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc
    except DeliveryMethodInvalidError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc
    except Exception as exc:
        await db.rollback()
        logger.error(
            "Ошибка обновления заказа %s: %s", order_id, str(exc), exc_info=True
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка обновления заказа",
        ) from exc

    await db.commit()
    await db.refresh(order)
    return ApiResponse(
        success=True,
        message="Заказ сохранён",
        data=SalesOrderResponseSchema.model_validate(order),
    )


# ==================================================================
# УДАЛЕНИЕ (через сервис, аудит внутри)
# ==================================================================
@router.delete(
    "/{order_id}",
    operation_id="deleteSalesOrderSalesOrdersOrderIdDelete",
    response_model=ApiResponse[SalesOrderResponseSchema],
)
async def delete_sales_order(
    order_id: uuid.UUID,
    current_session: CurrentUser,
    db: DBSession,
) -> ApiResponse[SalesOrderResponseSchema]:
    """Мягкое удаление с проверкой can_delete через AccessService + аудит."""
    try:
        order = await sales_order_service.delete(
            db,
            order_id=order_id,
            user=typing_cast(UserProtocol, current_session),
            tenant_id=current_session.tenant_id,
            is_superadmin=bool(current_session.is_superadmin),
        )
    except SalesOrderNotFoundError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except SalesOrderEditingLockedError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED, detail=str(exc)
        ) from exc
    except SalesOrderAccessDeniedError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)
        ) from exc
    except Exception as exc:
        await db.rollback()
        logger.error(
            "Ошибка удаления заказа %s: %s", order_id, str(exc), exc_info=True
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка удаления заказа",
        ) from exc

    await db.commit()
    return ApiResponse(
        success=True,
        message="Заказ удалён",
        data=SalesOrderResponseSchema.model_validate(order),
    )


# ==================================================================
# БЛОКИРОВКИ РЕДАКТИРОВАНИЯ (Правило №40, часть 7.1)
# ==================================================================
@router.post(
    "/{order_id}/lock",
    operation_id="acquireSalesOrderLockSalesOrdersOrderIdLockPost",
    response_model=ApiResponse[SalesOrderResponseSchema],
)
async def acquire_sales_order_lock(
    order_id: uuid.UUID,
    current_session: CurrentUser,
    db: DBSession,
) -> ApiResponse[SalesOrderResponseSchema]:
    """Захват пессимистической блокировки (423, если занято)."""
    try:
        order = await crud_sales_order.acquire_editing_lock(
            db,
            order_id=order_id,
            user=typing_cast(UserProtocol, current_session),
            tenant_id=current_session.tenant_id,
            user_id=current_session.id,
            is_superadmin=bool(current_session.is_superadmin),
        )
    except SalesOrderNotFoundError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except SalesOrderEditingLockedError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED, detail=str(exc)
        ) from exc
    except SalesOrderAccessDeniedError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)
        ) from exc
    except SalesOrderPermissionError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)
        ) from exc
    except Exception as exc:
        await db.rollback()
        logger.error(
            "Ошибка захвата блокировки заказа %s: %s",
            order_id,
            str(exc),
            exc_info=True,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка захвата блокировки",
        ) from exc

    await db.commit()
    await db.refresh(order)
    return ApiResponse(
        success=True,
        message="Блокировка захвачена",
        data=SalesOrderResponseSchema.model_validate(order),
    )


@router.delete(
    "/{order_id}/lock",
    operation_id="releaseSalesOrderLockSalesOrdersOrderIdLockDelete",
    response_model=ApiResponse[SalesOrderResponseSchema],
)
async def release_sales_order_lock(
    order_id: uuid.UUID,
    current_session: CurrentUser,
    db: DBSession,
) -> ApiResponse[SalesOrderResponseSchema]:
    """Освобождение пессимистической блокировки."""
    try:
        order = await crud_sales_order.release_editing_lock(
            db,
            order_id=order_id,
            user=typing_cast(UserProtocol, current_session),
            tenant_id=current_session.tenant_id,
            user_id=current_session.id,
            is_superadmin=bool(current_session.is_superadmin),
        )
    except SalesOrderNotFoundError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except SalesOrderEditingLockedError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED, detail=str(exc)
        ) from exc
    except Exception as exc:
        await db.rollback()
        logger.error(
            "Ошибка освобождения блокировки заказа %s: %s",
            order_id,
            str(exc),
            exc_info=True,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка освобождения блокировки",
        ) from exc

    await db.commit()
    await db.refresh(order)
    return ApiResponse(
        success=True,
        message="Блокировка освобождена",
        data=SalesOrderResponseSchema.model_validate(order),
    )