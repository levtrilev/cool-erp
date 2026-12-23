import logging
import uuid
from typing import cast

from fastapi import APIRouter, HTTPException

from app.core.access.schemas import UserProtocol
from app.core.audit import service as audit_service
from app.core.auth.dependencies import SuperAdminUser, CurrentUser, DBSession
from app.core.domains.crud import crud_domain
from app.core.domains.schemas import (
    DomainCreateSchema,
    DomainUpdateSchema,
    DomainResponseSchema,
)
from app.core.domains.service import domain_service
from app.core.schemas import ApiResponse, PaginatedResponse

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/domains", tags=["Domains"])


@router.get(
    "/",
    operation_id="getDomainsDomainsGet",
    response_model=ApiResponse[PaginatedResponse[DomainResponseSchema]],
)
async def get_domains(
    current_session: CurrentUser,
    db: DBSession,
    skip: int = 0,
    limit: int = 10,
    search: str | None = None,
):
    """Получение списка доменов."""
    items, total = await crud_domain.get_multi_paginated(
        db,
        tenant_id=current_session.tenant_id,
        skip=skip,
        limit=limit,
        search=search,
        search_field="name",
        user_is_superadmin=bool(current_session.is_superadmin),
    )
    paginated_data = PaginatedResponse(
        items=[DomainResponseSchema.model_validate(item) for item in items],
        total=total,
        page=(skip // limit) + 1 if limit > 0 else 1,
        size=limit,
    )
    return ApiResponse(
        success=True,
        message="Домены получены",
        data=paginated_data,
    )


@router.post(
    "/",
    operation_id="createDomainDomainsPost",
    response_model=ApiResponse[DomainResponseSchema],
    status_code=201,
)
async def create_domain(
    obj_in: DomainCreateSchema,
    current_session: SuperAdminUser,
    db: DBSession,
):
    """Создание домена. Только для суперадмина."""
    try:
        obj = await crud_domain.create(
            db,
            obj_in=obj_in,
            user_is_superadmin=True,
        )

        # ✅ АУДИТ создания
        await audit_service.log_data_create(
            db,
            tenant_id=current_session.tenant_id,
            user_id=current_session.id,
            entity_type="domain",
            entity_id=obj.id,
            entity_name=obj.name,
            changes=obj_in.model_dump(mode="json", exclude_unset=True),
        )

        await db.commit()
        await db.refresh(obj)
    except Exception as exc:
        await db.rollback()
        logger.error("Ошибка создания домена: %s", str(exc), exc_info=True)
        raise HTTPException(
            status_code=400,
            detail="Ошибка создания домена",
        ) from exc

    return ApiResponse(
        success=True,
        message="Домен создан",
        data=DomainResponseSchema.model_validate(obj),
    )


@router.put(
    "/{domain_id}",
    operation_id="updateDomainDomainsDomainIdPut",
    response_model=ApiResponse[DomainResponseSchema],
)
async def update_domain(
    domain_id: uuid.UUID,
    obj_in: DomainUpdateSchema,
    current_session: SuperAdminUser,
    db: DBSession,
):
    """Обновление домена. Только для суперадмина."""
    db_obj = await crud_domain.get(db, id=domain_id)
    if not db_obj:
        raise HTTPException(status_code=404, detail="Домен не найден")

    # ✅ Собираем old_values ДО обновления
    old_values: dict[str, object] = {}
    dump = obj_in.model_dump(exclude_unset=True)
    for field in dump:
        old_values[field] = getattr(db_obj, field, None)

    try:
        updated_obj = await crud_domain.update(
            db,
            db_obj=db_obj,
            obj_in=obj_in,
            user_is_superadmin=True,
        )

        # ✅ АУДИТ обновления
        await audit_service.log_data_update(
            db,
            tenant_id=current_session.tenant_id,
            user_id=current_session.id,
            entity_type="domain",
            entity_id=updated_obj.id,
            entity_name=updated_obj.name,
            old_values=old_values,
            new_values=dump,
        )

        await db.commit()
        await db.refresh(updated_obj)
    except Exception as exc:
        await db.rollback()
        logger.error("Ошибка обновления домена %s: %s", domain_id, str(exc), exc_info=True)
        raise HTTPException(
            status_code=400,
            detail="Ошибка обновления домена",
        ) from exc

    return ApiResponse(
        success=True,
        message="Домен обновлён",
        data=DomainResponseSchema.model_validate(updated_obj),
    )


@router.delete(
    "/{domain_id}",
    operation_id="deleteDomainDomainsDomainIdDelete",
    response_model=ApiResponse[DomainResponseSchema],
)
async def delete_domain(
    domain_id: uuid.UUID,
    current_session: SuperAdminUser,
    db: DBSession,
):
    """Удаление домена. Только для суперадмина."""
    try:
        # ✅ Всё делает сервис (загрузка, удаление, аудит-снимок)
        deleted_obj = await domain_service.delete(
            db,
            domain_id=domain_id,
            current_session=cast(UserProtocol, current_session),
        )
        await db.commit()
    except ValueError as exc:
        await db.rollback()
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        await db.rollback()
        logger.error("Ошибка удаления домена %s: %s", domain_id, str(exc), exc_info=True)
        raise HTTPException(
            status_code=400,
            detail="Ошибка удаления домена",
        ) from exc

    return ApiResponse(
        success=True,
        message="Домен удалён",
        data=DomainResponseSchema.model_validate(deleted_obj),
    )