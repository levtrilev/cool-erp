# backend/app/modules/sales/item_types/router.py
"""
Роутер типов номенклатуры: 8 эндпоинтов (Правило №40, часть 7.1 + ревизия №18).
GET    /sales/item-types/                       — список
GET    /sales/item-types/{item_type_id}/position — позиция записи (ревизия №18)
GET    /sales/item-types/{item_type_id}         — одна запись
POST   /sales/item-types/                       — создание
PUT    /sales/item-types/{item_type_id}         — сохранение (409/423)
DELETE /sales/item-types/{item_type_id}         — мягкое удаление
POST   /sales/item-types/{item_type_id}/lock    — захват блокировки
DELETE /sales/item-types/{item_type_id}/lock    — освобождение блокировки

⚠️ Порядок роутов: /{item_type_id}/position ДО /{item_type_id}.
"""
import uuid
import logging
from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import cast as typing_cast

from fastapi import APIRouter, HTTPException, status

from app.core.access.schemas import UserProtocol
from app.core.audit import service as audit_service
from app.core.auth.dependencies import CurrentUser, DBSession
from app.core.schemas import ApiResponse, PaginatedResponse, SortOrder
from app.modules.sales.item_types.crud import crud_sales_item_type
from app.modules.sales.item_types.exceptions import (
    SalesItemTypeEditingLockedError,
    SalesItemTypeNotFoundError,
    SalesItemTypePermissionError,
    SalesItemTypeVersionConflictError,
    SectionNotInTenantError,
)
from app.modules.sales.item_types.schemas import (
    SalesItemTypeCreateSchema,
    SalesItemTypePositionResponseSchema,
    SalesItemTypeResponseSchema,
    SalesItemTypeSortField,
    SalesItemTypeUpdateSchema,
)
from app.modules.sales.item_types.service import sales_item_type_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/sales/item-types", tags=["sales-item-types"])


def _parse_vat_filter(value: str | None) -> Decimal | None:
    """Числовой фильтр ставки НДС; некорректный ввод отклоняется явно (400)."""
    if value is None or value.strip() == "":
        return None
    try:
        return Decimal(value.strip().replace(",", "."))
    except InvalidOperation as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Некорректное числовое значение фильтра ставки НДС",
        ) from exc


# ==================================================================
# СПИСОК
# ==================================================================
@router.get(
    "/",
    response_model=ApiResponse[PaginatedResponse[SalesItemTypeResponseSchema]],
    operation_id="getSalesItemTypesSalesItemTypesGet",
)
async def get_sales_item_types(
    current_session: CurrentUser,
    db: DBSession,
    skip: int = 0,
    limit: int = 15,
    search: str | None = None,
    sort_by: SalesItemTypeSortField | None = None,
    sort_order: SortOrder = SortOrder.ASC,
    filter_name: str | None = None,
    filter_item_class: str | None = None,
    filter_vat_rate: str | None = None,
    filter_doc_number: str | None = None,
    filter_updated_at: datetime | None = None,
    filter_doc_status: str | None = None,
    filter_author_id: uuid.UUID | None = None,
    filter_section_id: uuid.UUID | None = None,
    filter_updated_from: datetime | None = None,
    filter_updated_to: datetime | None = None,
) -> ApiResponse[PaginatedResponse[SalesItemTypeResponseSchema]]:
    """Список типов номенклатуры с контролем доступа, сортировкой и фильтрами."""
    items, total = await crud_sales_item_type.get_multi(
        db,
        user=typing_cast(UserProtocol, current_session),
        tenant_id=current_session.tenant_id,
        is_superadmin=bool(current_session.is_superadmin),
        skip=skip,
        limit=limit,
        search=search,
        sort_by=sort_by,
        sort_order=sort_order,
        filter_name=filter_name,
        filter_item_class=filter_item_class,
        filter_vat_rate=_parse_vat_filter(filter_vat_rate),
        filter_doc_number=filter_doc_number,
        filter_updated_at=filter_updated_at,
        filter_doc_status=filter_doc_status,
        filter_author_id=filter_author_id,
        filter_section_id=filter_section_id,
        filter_updated_from=filter_updated_from,
        filter_updated_to=filter_updated_to,
    )
    paginated = PaginatedResponse[SalesItemTypeResponseSchema](
        items=[SalesItemTypeResponseSchema.model_validate(i) for i in items],
        total=total,
        page=(skip // limit) + 1 if limit > 0 else 1,
        size=limit,
    )
    return ApiResponse(success=True, message="Типы номенклатуры получены", data=paginated)


# ==================================================================
# ✅ РЕВИЗИЯ №18: ПОЗИЦИЯ ЗАПИСИ В ТОМ ЖЕ НАБОРЕ, ЧТО И СПИСОК
# ⚠️ Порядок роутов: /{item_type_id}/position ДО /{item_type_id}
# ==================================================================
@router.get(
    "/{item_type_id}/position",
    response_model=ApiResponse[SalesItemTypePositionResponseSchema],
    operation_id="getItemTypePositionSalesItemTypesItemTypeIdPositionGet",
)
async def get_sales_item_type_position(
    item_type_id: uuid.UUID,
    current_session: CurrentUser,
    db: DBSession,
    search: str | None = None,
    sort_by: SalesItemTypeSortField | None = None,
    sort_order: SortOrder = SortOrder.ASC,
    filter_name: str | None = None,
    filter_item_class: str | None = None,
    filter_vat_rate: str | None = None,
    filter_doc_number: str | None = None,
    filter_updated_at: datetime | None = None,
    filter_doc_status: str | None = None,
    filter_author_id: uuid.UUID | None = None,
    filter_section_id: uuid.UUID | None = None,
    filter_updated_from: datetime | None = None,
    filter_updated_to: datetime | None = None,
) -> ApiResponse[SalesItemTypePositionResponseSchema]:
    """Позиция записи для умной навигации (ревизия №18). Read-only."""
    try:
        position, total = await crud_sales_item_type.get_position(
            db,
            item_type_id=item_type_id,
            user=typing_cast(UserProtocol, current_session),
            tenant_id=current_session.tenant_id,
            is_superadmin=bool(current_session.is_superadmin),
            search=search,
            sort_by=sort_by,
            sort_order=sort_order,
            filter_name=filter_name,
            filter_item_class=filter_item_class,
            filter_vat_rate=_parse_vat_filter(filter_vat_rate),
            filter_doc_number=filter_doc_number,
            filter_updated_at=filter_updated_at,
            filter_doc_status=filter_doc_status,
            filter_author_id=filter_author_id,
            filter_section_id=filter_section_id,
            filter_updated_from=filter_updated_from,
            filter_updated_to=filter_updated_to,
        )
    except SalesItemTypeNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    return ApiResponse(
        success=True,
        message="Позиция получена",
        data=SalesItemTypePositionResponseSchema(position=position, total=total),
    )


# ==================================================================
# ОДНА ЗАПИСЬ
# ==================================================================
@router.get(
    "/{item_type_id}",
    operation_id="getSalesItemTypeSalesItemTypesItemTypeIdGet",
    response_model=ApiResponse[SalesItemTypeResponseSchema],
)
async def get_sales_item_type(
    item_type_id: uuid.UUID,
    current_session: CurrentUser,
    db: DBSession,
) -> ApiResponse[SalesItemTypeResponseSchema]:
    row = await crud_sales_item_type.get_for_user(
        db,
        item_type_id=item_type_id,
        user=typing_cast(UserProtocol, current_session),
        tenant_id=current_session.tenant_id,
        is_superadmin=bool(current_session.is_superadmin),
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Тип номенклатуры не найден"
        )
    return ApiResponse(
        success=True,
        message="Тип номенклатуры получен",
        data=SalesItemTypeResponseSchema.model_validate(row),
    )


# ==================================================================
# СОЗДАНИЕ (через сервис + аудит в роутере)
# ==================================================================
@router.post(
    "/",
    response_model=ApiResponse[SalesItemTypeResponseSchema],
    status_code=status.HTTP_201_CREATED,
    operation_id="createSalesItemTypeSalesItemTypesPost",
)
async def create_sales_item_type(
    obj_in: SalesItemTypeCreateSchema,
    current_session: CurrentUser,
    db: DBSession,
) -> ApiResponse[SalesItemTypeResponseSchema]:
    try:
        # ✅ Через сервис (outbox-событие внутри сервиса)
        row = await sales_item_type_service.create(
            db,
            obj_in=obj_in,
            user=typing_cast(UserProtocol, current_session),
            current_tenant_id=current_session.tenant_id,
            is_superadmin=bool(current_session.is_superadmin),
        )

        # ✅ Аудит создания — в роутере (как у товаров)
        await audit_service.log_data_create(
            db,
            tenant_id=row.tenant_id,
            user_id=current_session.id,
            entity_type="sales_item_type",
            entity_id=row.id,
            entity_name=row.name,
            changes=obj_in.model_dump(mode="json", exclude_unset=True),
        )

        await db.commit()
        await db.refresh(row)
    except SectionNotInTenantError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except SalesItemTypePermissionError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except Exception as exc:
        await db.rollback()
        logger.error("Ошибка создания типа номенклатуры: %s", str(exc), exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка создания типа номенклатуры",
        ) from exc

    return ApiResponse(
        success=True,
        message="Тип номенклатуры создан",
        data=SalesItemTypeResponseSchema.model_validate(row),
    )


# ==================================================================
# ОБНОВЛЕНИЕ (через сервис — аудит и outbox внутри)
# ==================================================================
@router.put(
    "/{item_type_id}",
    operation_id="updateSalesItemTypeSalesItemTypesItemTypeIdPut",
    response_model=ApiResponse[SalesItemTypeResponseSchema],
)
async def update_sales_item_type(
    item_type_id: uuid.UUID,
    obj_in: SalesItemTypeUpdateSchema,
    current_session: CurrentUser,
    db: DBSession,
) -> ApiResponse[SalesItemTypeResponseSchema]:
    try:
        # ✅ Всё делает сервис (old_values, аудит, outbox, обновление)
        row = await sales_item_type_service.update(
            db,
            item_type_id=item_type_id,
            obj_in=obj_in,
            user=typing_cast(UserProtocol, current_session),
            user_id=current_session.id,
            current_tenant_id=current_session.tenant_id,
            is_superadmin=bool(current_session.is_superadmin),
        )

        await db.commit()
        await db.refresh(row)
    except SalesItemTypeNotFoundError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except SalesItemTypeVersionConflictError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except SalesItemTypeEditingLockedError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_423_LOCKED, detail=str(exc)) from exc
    except SalesItemTypePermissionError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except SectionNotInTenantError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:
        await db.rollback()
        logger.error("Ошибка обновления: %s", str(exc), exc_info=True)
        raise HTTPException(status_code=400, detail="Ошибка обновления") from exc

    return ApiResponse(
        success=True,
        message="Сохранено",
        data=SalesItemTypeResponseSchema.model_validate(row),
    )


# ==================================================================
# УДАЛЕНИЕ (через сервис — аудит и outbox внутри)
# ==================================================================
@router.delete(
    "/{item_type_id}",
    operation_id="deleteSalesItemTypeSalesItemTypesItemTypeIdDelete",
    response_model=ApiResponse[SalesItemTypeResponseSchema],
)
async def delete_sales_item_type(
    item_type_id: uuid.UUID,
    current_session: CurrentUser,
    db: DBSession,
) -> ApiResponse[SalesItemTypeResponseSchema]:
    try:
        # ✅ Через сервис (он сам пишет аудит удаления и outbox-событие)
        row = await sales_item_type_service.delete(
            db,
            item_type_id=item_type_id,
            user=typing_cast(UserProtocol, current_session),
            user_id=current_session.id,
            current_tenant_id=current_session.tenant_id,
            is_superadmin=bool(current_session.is_superadmin),
        )
        await db.commit()
    except SalesItemTypeNotFoundError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except SalesItemTypeEditingLockedError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_423_LOCKED, detail=str(exc)) from exc
    except Exception as exc:
        await db.rollback()
        logger.error(
            "Ошибка удаления типа номенклатуры %s: %s",
            item_type_id, str(exc), exc_info=True,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка удаления типа номенклатуры",
        ) from exc

    return ApiResponse(
        success=True,
        message="Тип номенклатуры удалён",
        data=SalesItemTypeResponseSchema.model_validate(row),
    )


# ==================================================================
# БЛОКИРОВКИ РЕДАКТИРОВАНИЯ (Правило №40, часть 7.1)
# ==================================================================
@router.post(
    "/{item_type_id}/lock",
    operation_id="acquireSalesItemTypeLockSalesItemTypesItemTypeIdLockPost",
    response_model=ApiResponse[SalesItemTypeResponseSchema],
)
async def acquire_sales_item_type_lock(
    item_type_id: uuid.UUID,
    current_session: CurrentUser,
    db: DBSession,
) -> ApiResponse[SalesItemTypeResponseSchema]:
    try:
        row = await crud_sales_item_type.acquire_editing_lock(
            db,
            item_type_id=item_type_id,
            user=typing_cast(UserProtocol, current_session),
            tenant_id=current_session.tenant_id,
            user_id=typing_cast(UserProtocol, current_session).id,
            is_superadmin=bool(current_session.is_superadmin),
        )
        await db.commit()
        await db.refresh(row)
    except SalesItemTypeNotFoundError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except SalesItemTypeEditingLockedError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_423_LOCKED, detail=str(exc)) from exc
    except SalesItemTypePermissionError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except Exception as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка захвата блокировки",
        ) from exc

    return ApiResponse(
        success=True,
        message="Блокировка захвачена",
        data=SalesItemTypeResponseSchema.model_validate(row),
    )


@router.delete(
    "/{item_type_id}/lock",
    operation_id="releaseSalesItemTypeLockSalesItemTypesItemTypeIdLockDelete",
    response_model=ApiResponse[SalesItemTypeResponseSchema],
)
async def release_sales_item_type_lock(
    item_type_id: uuid.UUID,
    current_session: CurrentUser,
    db: DBSession,
) -> ApiResponse[SalesItemTypeResponseSchema]:
    try:
        row = await crud_sales_item_type.release_editing_lock(
            db,
            item_type_id=item_type_id,
            user=typing_cast(UserProtocol, current_session),
            tenant_id=current_session.tenant_id,
            user_id=typing_cast(UserProtocol, current_session).id,
            is_superadmin=bool(current_session.is_superadmin),
        )
        await db.commit()
        await db.refresh(row)
    except SalesItemTypeNotFoundError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except SalesItemTypeEditingLockedError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_423_LOCKED, detail=str(exc)) from exc
    except Exception as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка освобождения блокировки",
        ) from exc

    return ApiResponse(
        success=True,
        message="Блокировка освобождена",
        data=SalesItemTypeResponseSchema.model_validate(row),
    )