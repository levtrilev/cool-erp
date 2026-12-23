"""FastAPI роутер для компаний с блокировками (Правило №40, часть 7)
и контролем доступа (ТЗ RBAC/ABAC §8)."""
import logging
from typing import cast
import uuid
from datetime import datetime
from fastapi import APIRouter, HTTPException, status

from app.core.access.schemas import UserProtocol
from app.core.auth.dependencies import DBSession, CurrentUser
from app.core.schemas import ApiResponse, PaginatedResponse, SortOrder
from app.modules.business_partners.companies.crud import crud_company
from app.modules.business_partners.companies.exceptions import (
    CompanyEditingLockedError,
    CompanyNotFoundError,
    CompanyVersionConflictError,
    CompanyPermissionError,
)
from app.modules.business_partners.companies.schemas import (
    BpCompanyCreateSchema,
    BpCompanyPositionResponseSchema,
    BpCompanyResponseSchema,
    BpCompanyUpdateSchema,
    BpCompanySortField,
)
from app.modules.business_partners.companies.service import company_service

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/business-partners/companies",
    tags=["Business Partners: Companies"],
)


# ==================================================================
# СПИСОК И ОДНОЧНАЯ ЗАПИСЬ (прямые вызовы CRUD)
# ==================================================================


@router.get(
    "/",
    response_model=ApiResponse[PaginatedResponse[BpCompanyResponseSchema]],
    operation_id="listCompaniesBusinessPartnersCompaniesGet",
)
async def list_companies(
    db: DBSession,
    session: CurrentUser,
    skip: int = 0,
    limit: int = 100,
    search: str | None = None,
    # ✅ СОРТИРОВКА
    sort_by: BpCompanySortField | None = None,
    sort_order: SortOrder = SortOrder.ASC,
    # ✅ ФИЛЬТРЫ
    filter_section_id: uuid.UUID | None = None,
    filter_region_id: uuid.UUID | None = None,
    filter_is_customer: bool | None = None,
    filter_is_supplier: bool | None = None,
    filter_updated_from: datetime | None = None,
    filter_updated_to: datetime | None = None,
) -> ApiResponse[PaginatedResponse[BpCompanyResponseSchema]]:
    """Список компаний с контролем доступа, фильтрами и сортировкой."""
    items, total = await crud_company.get_multi(
        db,
        user=cast(UserProtocol, session),
        tenant_id=session.tenant_id,
        is_superadmin=bool(session.is_superadmin),
        skip=skip,
        limit=limit,
        search=search,
        sort_by=sort_by,
        sort_order=sort_order,
        filter_section_id=filter_section_id,
        filter_region_id=filter_region_id,
        filter_is_customer=filter_is_customer,
        filter_is_supplier=filter_is_supplier,
        filter_updated_from=filter_updated_from,
        filter_updated_to=filter_updated_to,
    )
    return ApiResponse(
        success=True,
        message="Контрагенты получены",
        data=PaginatedResponse(
            items=[BpCompanyResponseSchema.model_validate(i) for i in items],
            total=total,
            page=(skip // limit) + 1,
            size=limit,
        ),
    )


# ✅ ВАЖНО: /{company_id}/position ДО /{company_id} (п.32)
@router.get(
    "/{company_id}/position",
    response_model=ApiResponse[BpCompanyPositionResponseSchema],
    operation_id="getCompanyPositionBusinessPartnersCompaniesCompanyIdPositionGet",
)
async def get_company_position(
    company_id: uuid.UUID,
    db: DBSession,
    session: CurrentUser,
    search: str | None = None,
    sort_by: BpCompanySortField | None = None,
    sort_order: SortOrder = SortOrder.ASC,
    filter_section_id: uuid.UUID | None = None,
    filter_region_id: uuid.UUID | None = None,
    filter_is_customer: bool | None = None,
    filter_is_supplier: bool | None = None,
    filter_updated_from: datetime | None = None,
    filter_updated_to: datetime | None = None,
) -> ApiResponse[BpCompanyPositionResponseSchema]:
    """Позиция записи для умной навигации (ревизия №18). Read-only."""
    try:
        position, total = await crud_company.get_position(
            db,
            company_id=company_id,
            user=cast(UserProtocol, session),
            tenant_id=session.tenant_id,
            is_superadmin=bool(session.is_superadmin),
            search=search,
            sort_by=sort_by,
            sort_order=sort_order,
            filter_section_id=filter_section_id,
            filter_region_id=filter_region_id,
            filter_is_customer=filter_is_customer,
            filter_is_supplier=filter_is_supplier,
            filter_updated_from=filter_updated_from,
            filter_updated_to=filter_updated_to,
        )
    except CompanyNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    return ApiResponse(
        success=True,
        message="Позиция получена",
        data=BpCompanyPositionResponseSchema(position=position, total=total),
    )


@router.get(
    "/{company_id}",
    response_model=ApiResponse[BpCompanyResponseSchema],
    operation_id="getCompanyBusinessPartnersCompaniesCompanyIdGet",
)
async def get_company(
    company_id: uuid.UUID,
    db: DBSession,
    session: CurrentUser,
) -> ApiResponse[BpCompanyResponseSchema]:
    """Одна компания с контролем доступа (ТЗ §2.3 — нет права ⇒ 404)."""
    company = await crud_company.get_for_user(
        db,
        company_id=company_id,
        user=cast(UserProtocol, session),
        tenant_id=session.tenant_id,
        is_superadmin=bool(session.is_superadmin),
    )
    if company is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Компания не найдена")
    return ApiResponse(
        success=True,
        message="Компания получена",
        data=BpCompanyResponseSchema.model_validate(company),
    )


# ==================================================================
# СОЗДАНИЕ / ОБНОВЛЕНИЕ / УДАЛЕНИЕ (через сервисный слой)
# ==================================================================


@router.post(
    "/",
    response_model=ApiResponse[BpCompanyResponseSchema],
    operation_id="createCompanyBusinessPartnersCompaniesPost",
)
async def create_company(
    data: BpCompanyCreateSchema,
    db: DBSession,
    session: CurrentUser,
) -> ApiResponse[BpCompanyResponseSchema]:
    """Создание компании."""
    try:
        company = await company_service.create(
            db,
            obj_in=data,
            user=cast(UserProtocol, session),
            user_id=session.id,
            current_tenant_id=session.tenant_id,
            is_superadmin=bool(session.is_superadmin),
        )
    except PermissionError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except Exception as exc:
        await db.rollback()
        logger.error("Ошибка создания компании: %s", str(exc), exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка создания компании",
        ) from exc
    # ✅ Правило №40, часть 8.1: commit выполняется в роутере
    await db.commit()
    await db.refresh(company)
    return ApiResponse(
        success=True,
        message="Компания создана",
        data=BpCompanyResponseSchema.model_validate(company),
    )


@router.put(
    "/{company_id}",
    response_model=ApiResponse[BpCompanyResponseSchema],
    operation_id="updateCompanyBusinessPartnersCompaniesCompanyIdPut",
)
async def update_company(
    company_id: uuid.UUID,
    data: BpCompanyUpdateSchema,
    db: DBSession,
    session: CurrentUser,
) -> ApiResponse[BpCompanyResponseSchema]:
    """Сохранение с проверкой версии (409), блокировки (423) и контроля доступа."""
    try:
        company = await company_service.update(
            db,
            company_id=company_id,
            obj_in=data,
            user=cast(UserProtocol, session),
            user_id=session.id,
            current_tenant_id=session.tenant_id,
            is_superadmin=bool(session.is_superadmin),
        )
    except CompanyNotFoundError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except CompanyPermissionError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except CompanyVersionConflictError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except CompanyEditingLockedError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_423_LOCKED, detail=str(exc)) from exc
    except Exception as exc:
        await db.rollback()
        logger.error("Ошибка обновления компании %s: %s", company_id, str(exc), exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка обновления компании",
        ) from exc
    await db.commit()
    await db.refresh(company)
    return ApiResponse(
        success=True,
        message="Компания обновлена",
        data=BpCompanyResponseSchema.model_validate(company),
    )


@router.delete(
    "/{company_id}",
    response_model=ApiResponse[BpCompanyResponseSchema],
    operation_id="deleteCompanyBusinessPartnersCompaniesCompanyIdDelete",
)
async def delete_company(
    company_id: uuid.UUID,
    db: DBSession,
    session: CurrentUser,
) -> ApiResponse[BpCompanyResponseSchema]:
    """Мягкое удаление с проверкой блокировки (423) и контроля доступа (can_delete)."""
    try:
        company = await company_service.delete(
            db,
            company_id=company_id,
            user=cast(UserProtocol, session),
            user_id=session.id,
            current_tenant_id=session.tenant_id,
            is_superadmin=bool(session.is_superadmin),
        )
    except CompanyNotFoundError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except CompanyEditingLockedError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_423_LOCKED, detail=str(exc)) from exc
    except Exception as exc:
        await db.rollback()
        logger.error("Ошибка удаления компании %s: %s", company_id, str(exc), exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка удаления компании",
        ) from exc
    await db.commit()
    return ApiResponse(
        success=True,
        message="Компания удалена",
        data=BpCompanyResponseSchema.model_validate(company),
    )


# ==================================================================
# БЛОКИРОВКИ РЕДАКТИРОВАНИЯ (Правило №40, часть 7.1)
# ==================================================================


@router.post(
    "/{company_id}/lock",
    response_model=ApiResponse[BpCompanyResponseSchema],
    operation_id="acquireCompanyLockBusinessPartnersCompaniesCompanyIdLockPost",
)
async def acquire_company_lock(
    company_id: uuid.UUID,
    db: DBSession,
    session: CurrentUser,
) -> ApiResponse[BpCompanyResponseSchema]:
    """Захват пессимистической блокировки редактирования."""
    try:
        company = await crud_company.acquire_editing_lock(
            db,
            company_id=company_id,
            user=cast(UserProtocol, session),
            tenant_id=session.tenant_id,
            user_id=session.id,
            is_superadmin=bool(session.is_superadmin),
        )
    except CompanyNotFoundError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except CompanyPermissionError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except CompanyEditingLockedError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_423_LOCKED, detail=str(exc)) from exc
    except Exception as exc:
        await db.rollback()
        logger.error("Ошибка захвата блокировки компании %s: %s", company_id, str(exc), exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка захвата блокировки",
        ) from exc
    await db.commit()
    await db.refresh(company)
    return ApiResponse(
        success=True,
        message="Блокировка захвачена",
        data=BpCompanyResponseSchema.model_validate(company),
    )


@router.delete(
    "/{company_id}/lock",
    response_model=ApiResponse[BpCompanyResponseSchema],
    operation_id="releaseCompanyLockBusinessPartnersCompaniesCompanyIdLockDelete",
)
async def release_company_lock(
    company_id: uuid.UUID,
    db: DBSession,
    session: CurrentUser,
) -> ApiResponse[BpCompanyResponseSchema]:
    """Освобождение пессимистической блокировки редактирования."""
    try:
        company = await crud_company.release_editing_lock(
            db,
            company_id=company_id,
            user=cast(UserProtocol, session),
            tenant_id=session.tenant_id,
            user_id=session.id,
            is_superadmin=bool(session.is_superadmin),
        )
    except CompanyNotFoundError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except CompanyEditingLockedError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_423_LOCKED, detail=str(exc)) from exc
    except Exception as exc:
        await db.rollback()
        logger.error("Ошибка освобождения блокировки компании %s: %s", company_id, str(exc), exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка освобождения блокировки",
        ) from exc
    await db.commit()
    await db.refresh(company)
    return ApiResponse(
        success=True,
        message="Блокировка освобождена",
        data=BpCompanyResponseSchema.model_validate(company),
    )