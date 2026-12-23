import logging
import uuid
from typing import cast

from fastapi import APIRouter, HTTPException

from app.core.access.schemas import UserProtocol
from app.core.audit import service as audit_service
from app.core.auth.dependencies import SuperAdminUser, CurrentUser, DBSession
from app.core.doctypes.crud import crud_doctype
from app.core.doctypes.schemas import (
    DoctypeCreateSchema,
    DoctypeUpdateSchema,
    DoctypeResponseSchema,
)
from app.core.doctypes.service import doctype_service
from app.core.schemas import ApiResponse, PaginatedResponse

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/doctypes", tags=["Doctypes"])


@router.get(
    "/",
    operation_id="getDoctypesDoctypesGet",
    response_model=ApiResponse[PaginatedResponse[DoctypeResponseSchema]],
)
async def get_doctypes(
    current_session: CurrentUser,
    db: DBSession,
    available_for_tenant_id: uuid.UUID | None = None,
    domain_id: uuid.UUID | None = None,
    skip: int = 0,
    limit: int = 10,
    search: str | None = None,
):
    """Получение списка типов документов."""
    items, total = await crud_doctype.get_multi_paginated(
        db,
        tenant_id=current_session.tenant_id,
        skip=skip,
        limit=limit,
        search=search,
        user_is_superadmin=bool(current_session.is_superadmin),
        target_tenant_id=available_for_tenant_id,
        domain_id=domain_id,
    )
    paginated_data = PaginatedResponse(
        items=[DoctypeResponseSchema.model_validate(item) for item in items],
        total=total,
        page=(skip // limit) + 1 if limit > 0 else 1,
        size=limit,
    )
    return ApiResponse(
        success=True,
        message="Типы документов получены",
        data=paginated_data,
    )


@router.post(
    "/",
    operation_id="createDoctypeDoctypesPost",
    response_model=ApiResponse[DoctypeResponseSchema],
    status_code=201,
)
async def create_doctype(
    obj_in: DoctypeCreateSchema,
    current_session: SuperAdminUser,
    db: DBSession,
):
    """Создание типа документа. Только для суперадмина."""
    try:
        obj = await crud_doctype.create(
            db,
            obj_in=obj_in,
            tenant_id=current_session.tenant_id,
            user_is_superadmin=True,
        )

        # ✅ АУДИТ создания
        await audit_service.log_data_create(
            db,
            tenant_id=current_session.tenant_id,
            user_id=current_session.id,
            entity_type="doctype",
            entity_id=obj.id,
            entity_name=obj.doctype_name,
            changes=obj_in.model_dump(mode="json", exclude_unset=True),
        )

        await db.commit()
        await db.refresh(obj)
    except Exception as exc:
        await db.rollback()
        logger.error("Ошибка создания типа документа: %s", str(exc), exc_info=True)
        raise HTTPException(
            status_code=400,
            detail="Ошибка создания типа документа",
        ) from exc

    return ApiResponse(
        success=True,
        message="Тип документа создан",
        data=DoctypeResponseSchema.model_validate(obj),
    )


@router.put(
    "/{doctype_id}",
    operation_id="updateDoctypeDoctypesDoctypeIdPut",
    response_model=ApiResponse[DoctypeResponseSchema],
)
async def update_doctype(
    doctype_id: uuid.UUID,
    obj_in: DoctypeUpdateSchema,
    current_session: SuperAdminUser,
    db: DBSession,
):
    """Обновление типа документа. Только для суперадмина."""
    db_obj = await crud_doctype.get(db, id=doctype_id)
    if not db_obj:
        raise HTTPException(status_code=404, detail="Тип документа не найден")

    # ✅ Собираем old_values ДО обновления
    old_values: dict[str, object] = {}
    dump = obj_in.model_dump(exclude_unset=True)
    for field in dump:
        old_values[field] = getattr(db_obj, field, None)

    try:
        updated_obj = await crud_doctype.update(
            db,
            db_obj=db_obj,
            obj_in=obj_in,
            tenant_id=current_session.tenant_id,
            user_is_superadmin=True,
        )

        # ✅ АУДИТ обновления
        await audit_service.log_data_update(
            db,
            tenant_id=current_session.tenant_id,
            user_id=current_session.id,
            entity_type="doctype",
            entity_id=updated_obj.id,
            entity_name=updated_obj.doctype_name,
            old_values=old_values,
            new_values=dump,
        )

        await db.commit()
        await db.refresh(updated_obj)
    except Exception as exc:
        await db.rollback()
        logger.error("Ошибка обновления типа документа %s: %s", doctype_id, str(exc), exc_info=True)
        raise HTTPException(
            status_code=400,
            detail="Ошибка обновления типа документа",
        ) from exc

    return ApiResponse(
        success=True,
        message="Тип документа обновлён",
        data=DoctypeResponseSchema.model_validate(updated_obj),
    )


@router.delete(
    "/{doctype_id}",
    operation_id="deleteDoctypeDoctypesDoctypeIdDelete",
    response_model=ApiResponse[DoctypeResponseSchema],
)
async def delete_doctype(
    doctype_id: uuid.UUID,
    current_session: SuperAdminUser,
    db: DBSession,
):
    """Удаление типа документа. Только для суперадмина."""
    try:
        # ✅ Всё делает сервис (загрузка, удаление, аудит-снимок + extra_changes tenant_ids)
        deleted_obj = await doctype_service.delete(
            db,
            doctype_id=doctype_id,
            current_session=cast(UserProtocol, current_session),
        )
        await db.commit()
    except ValueError as exc:
        await db.rollback()
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        await db.rollback()
        logger.error("Ошибка удаления типа документа %s: %s", doctype_id, str(exc), exc_info=True)
        raise HTTPException(
            status_code=400,
            detail="Ошибка удаления типа документа",
        ) from exc

    return ApiResponse(
        success=True,
        message="Тип документа удалён",
        data=DoctypeResponseSchema.model_validate(deleted_obj),
    )