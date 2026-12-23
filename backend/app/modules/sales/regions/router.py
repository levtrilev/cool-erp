# backend/app/modules/sales/regions/router.py
"""FastAPI роутер для регионов с блокировками (Правило №40, часть 7).
✅ Архитектурные решения:
- Проверка доступа делегирована в AccessService (через CRUD)
- Список: AccessService.build_access_filter (кросс-организационная видимость)
- Один документ: AccessService.resolve_access (полная проверка)
- Редактирование/удаление: проверка уровня доступа и can_delete
✅ Контракт статусов (правило №39, эталон sales-orders/notes):
- 403 — недостаточно прав на редактирование (ТЗ §5.4: режим «только чтение»)
- 423 — документ захвачен другим пользователем (пессимистическая блокировка)
✅ Ревизия №18 (гайд п.32):
- GET /{region_id}/position — серверная позиция записи
- Параметры позиции совпадают с параметрами списка (search, sort_by, sort_order, filter_updated_from/to)
- Порядок роутов: /{region_id}/position ДО /{region_id}
"""

import logging
from datetime import datetime
from typing import cast
import uuid
from fastapi import APIRouter, HTTPException, status
from app.core.access.schemas import ACCESS_LEVEL_AUTHOR, UserProtocol
from app.core.auth.dependencies import DBSession, CurrentUser
from app.core.schemas import ApiResponse, PaginatedResponse, SortOrder
from app.modules.sales.regions.crud import (
    crud_region,
    RegionEditingLockedError,
    RegionNotFoundError,
    RegionVersionConflictError,
)
from app.modules.sales.regions.schemas import (
    SalesRegionCreateSchema,
    SalesRegionPositionResponseSchema,
    SalesRegionResponseSchema,
    SalesRegionSortField,
    SalesRegionUpdateSchema,
)
from app.modules.sales.regions.service import region_service

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/sales/regions",
    tags=["Sales: regions"],
)


# ==================================================================
# СПИСОК
# ==================================================================
@router.get(
    "/",
    response_model=ApiResponse[PaginatedResponse[SalesRegionResponseSchema]],
    operation_id="listRegionsSalesRegionsGet",
)
async def list_regions(
    db: DBSession,
    session: CurrentUser,
    skip: int = 0,
    limit: int = 100,
    search: str | None = None,
    sort_by: SalesRegionSortField | None = None,
    sort_order: SortOrder = SortOrder.ASC,
    filter_updated_from: datetime | None = None,
    filter_updated_to: datetime | None = None,
) -> ApiResponse[PaginatedResponse[SalesRegionResponseSchema]]:
    """
    Список регионов с фильтрацией через AccessService.
    ✅ AccessService.build_access_filter() обеспечивает:
      - Кросс-организационную видимость для раздела «Общий» (ТЗ §4.3.1)
      - Фильтрацию по ролям и permissions (ТЗ §3.2, §3.4)
      - Тег-проверку на уровне SQL (ТЗ §6)
      - Фильтрация выполняется на уровне SQL (ТЗ §3.1.4)
    """
    items, total = await crud_region.get_multi(
        db,
        user=cast(UserProtocol, session),
        skip=skip,
        limit=limit,
        search=search,
        sort_by=sort_by,
        sort_order=sort_order,
        filter_updated_from=filter_updated_from,
        filter_updated_to=filter_updated_to,
    )
    return ApiResponse(
        success=True,
        message="Регионы получены",
        data=PaginatedResponse(
            items=[SalesRegionResponseSchema.model_validate(i) for i in items],
            total=total,
            page=(skip // limit) + 1,
            size=limit,
        ),
    )


# ==================================================================
# ✅ РЕВИЗИЯ №18: ПОЗИЦИЯ ЗАПИСИ (гайд п.32)
# ⚠️ Порядок роутов: /{region_id}/position ДО /{region_id}
# ==================================================================
@router.get(
    "/{region_id}/position",
    response_model=ApiResponse[SalesRegionPositionResponseSchema],
    operation_id="getRegionPositionSalesRegionsRegionIdPositionGet",
)
async def get_region_position(
    region_id: uuid.UUID,
    db: DBSession,
    session: CurrentUser,
    search: str | None = None,
    sort_by: SalesRegionSortField | None = None,
    sort_order: SortOrder = SortOrder.ASC,
    filter_updated_from: datetime | None = None,
    filter_updated_to: datetime | None = None,
) -> ApiResponse[SalesRegionPositionResponseSchema]:
    """Позиция записи для умной навигации (ревизия №18). Read-only.

    Параметры совпадают с параметрами списка: search, sort_by, sort_order,
    filter_updated_from/to. Возвращает 404, если запись невидима или не существует.
    """
    try:
        position, total = await crud_region.get_position(
            db,
            region_id=region_id,
            user=cast(UserProtocol, session),
            search=search,
            sort_by=sort_by,
            sort_order=sort_order,
            filter_updated_from=filter_updated_from,
            filter_updated_to=filter_updated_to,
        )
    except RegionNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    return ApiResponse(
        success=True,
        message="Позиция получена",
        data=SalesRegionPositionResponseSchema(position=position, total=total),
    )


# ==================================================================
# СОЗДАНИЕ
# ==================================================================
@router.post(
    "/",
    response_model=ApiResponse[SalesRegionResponseSchema],
    operation_id="createRegionSalesRegionsPost",
)
async def create_region(
    data: SalesRegionCreateSchema,
    db: DBSession,
    session: CurrentUser,
) -> ApiResponse[SalesRegionResponseSchema]:
    """
    Создание региона.
    Обработка ошибок:
      - 403: попытка создания в платформенном разделе не суперадмином (ТЗ §4.3.6)
        или недостаточный уровень доступа (level < 2, ТЗ §5.4)
      - 400: раздел не найден или иные ошибки валидации
    """
    try:
        region = await region_service.create(
            db,
            obj_in=data,
            user=cast(UserProtocol, session),
        )
    except PermissionError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)
        ) from exc
    except ValueError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc
    except Exception as exc:
        await db.rollback()
        logger.error("Ошибка создания региона: %s", str(exc), exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка создания региона",
        ) from exc
    # ✅ Правило №40, часть 8.1: commit выполняется в роутере
    await db.commit()
    await db.refresh(region)
    return ApiResponse(
        success=True,
        message="Регион создан",
        data=SalesRegionResponseSchema.model_validate(region),
    )


# ==================================================================
# ОДИН ДОКУМЕНТ
# ==================================================================
@router.get(
    "/{region_id}",
    response_model=ApiResponse[SalesRegionResponseSchema],
    operation_id="getRegionSalesRegionsRegionIdGet",
)
async def get_region(
    region_id: uuid.UUID,
    db: DBSession,
    session: CurrentUser,
) -> ApiResponse[SalesRegionResponseSchema]:
    """
    Один регион с полной проверкой доступа через AccessService.
    ✅ Возвращает 404, если документ не существует для пользователя
    (ТЗ §2.3, §2.6: скрытые записи не возвращаются).
    """
    region = await crud_region.get_for_user(
        db,
        region_id=region_id,
        user=cast(UserProtocol, session),
    )
    if region is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Регион не найден"
        )
    return ApiResponse(
        success=True,
        message="Регион получен",
        data=SalesRegionResponseSchema.model_validate(region),
    )


# ==================================================================
# ОБНОВЛЕНИЕ
# ==================================================================
@router.put(
    "/{region_id}",
    response_model=ApiResponse[SalesRegionResponseSchema],
    operation_id="updateRegionSalesRegionsRegionIdPut",
)
async def update_region(
    region_id: uuid.UUID,
    data: SalesRegionUpdateSchema,
    db: DBSession,
    session: CurrentUser,
) -> ApiResponse[SalesRegionResponseSchema]:
    """
    Сохранение с проверкой:
    - Уровня доступа (нужен >= 2 для редактирования) → 403 при нехватке
    - Оптимистической блокировки (409)
    - Пессимистической блокировки (423)
    """
    # ✅ Проверяем право на редактирование через AccessService
    access_result = await crud_region.check_edit_access(
        db,
        region_id=region_id,
        user=cast(UserProtocol, session),
    )
    if access_result is None:
        # Документ не существует для пользователя (ТЗ §2.3)
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Регион не найден"
        )
    if access_result.level < ACCESS_LEVEL_AUTHOR:
        # ✅ ТЗ §5.4: право на чтение есть, но недостаточный уровень
        # для изменения → фронтенд открывает форму в режиме «только чтение».
        # ✅ ТЗ §4.3.3: в разделе «Общий» все кроме суперадмина — только чтение.
        # ✅ Контракт статусов: 403 — нет права на редактирование
        # (423 зарезервирован за блокировкой другим пользователем).
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Недостаточно прав для редактирования региона",
        )
    try:
        region = await region_service.update(
            db,
            region_id=region_id,
            obj_in=data,
            user=cast(UserProtocol, session),
        )
    except RegionNotFoundError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except RegionVersionConflictError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=str(exc)
        ) from exc
    except RegionEditingLockedError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED, detail=str(exc)
        ) from exc
    except PermissionError as exc:
        await db.rollback()
        # Попытка переместить в платформенный раздел не суперадмином
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)
        ) from exc
    except ValueError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc
    except Exception as exc:
        await db.rollback()
        logger.error(
            "Ошибка обновления региона %s: %s", region_id, str(exc), exc_info=True
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка обновления региона",
        ) from exc
    await db.commit()
    await db.refresh(region)
    return ApiResponse(
        success=True,
        message="Регион обновлён",
        data=SalesRegionResponseSchema.model_validate(region),
    )


# ==================================================================
# УДАЛЕНИЕ
# ==================================================================
@router.delete(
    "/{region_id}",
    response_model=ApiResponse[SalesRegionResponseSchema],
    operation_id="deleteRegionSalesRegionsRegionIdDelete",
)
async def delete_region(
    region_id: uuid.UUID,
    db: DBSession,
    session: CurrentUser,
) -> ApiResponse[SalesRegionResponseSchema]:
    """
    Мягкое удаление с проверкой права на удаление и блокировки.
    ✅ Контракт статусов (правило №39, эталон sales-orders/notes):
    - 403 — нет права на удаление (can_delete = false, ТЗ §5.2, §4.3.3)
    - 423 — регион захвачен другим пользователем (пессимистическая блокировка)
    """
    # Проверяем право на удаление через AccessService
    access_result = await crud_region.check_edit_access(
        db,
        region_id=region_id,
        user=cast(UserProtocol, session),
    )
    if access_result is None:
        # Документ не существует для пользователя (ТЗ §2.3)
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Регион не найден"
        )
    if not access_result.can_delete:
        # ✅ 403 — недостаточно прав, а не блокировка: в разделе «Общий»
        # can_delete всегда false для не-суперадмина (ТЗ §4.3.3, §5.2.5).
        # 423 зарезервирован за занятостью документа другим пользователем.
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Нет прав на удаление региона",
        )
    try:
        region = await region_service.delete(
            db,
            region_id=region_id,
            user=cast(UserProtocol, session),
        )
    except RegionNotFoundError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except RegionEditingLockedError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED, detail=str(exc)
        ) from exc
    except Exception as exc:
        await db.rollback()
        logger.error(
            "Ошибка удаления региона %s: %s", region_id, str(exc), exc_info=True
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка удаления региона",
        ) from exc
    await db.commit()
    return ApiResponse(
        success=True,
        message="Регион удалён",
        data=SalesRegionResponseSchema.model_validate(region),
    )


# ==================================================================
# БЛОКИРОВКИ РЕДАКТИРОВАНИЯ (Правило №40, часть 7.1)
# ==================================================================
@router.post(
    "/{region_id}/lock",
    response_model=ApiResponse[SalesRegionResponseSchema],
    operation_id="acquireRegionLockSalesRegionsRegionIdLockPost",
)
async def acquire_region_lock(
    region_id: uuid.UUID,
    db: DBSession,
    session: CurrentUser,
) -> ApiResponse[SalesRegionResponseSchema]:
    """
    Захват пессимистической блокировки редактирования.
    ✅ Перед захватом проверяется право на редактирование:
    если уровень < 2 (автор) — блокировка не захватывается,
    фронтенд по коду 403 открывает форму в режиме «только чтение» (ТЗ §5.4).
    """
    # Проверяем право на редактирование перед захватом блокировки
    access_result = await crud_region.check_edit_access(
        db,
        region_id=region_id,
        user=cast(UserProtocol, session),
    )
    if access_result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Регион не найден"
        )
    if access_result.level < ACCESS_LEVEL_AUTHOR:
        # ✅ 403 — недостаточно прав (не 423: документ никем не занят,
        # пользователь просто не имеет права изменения, ТЗ §4.3.3, §5.4)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Недостаточно прав для редактирования региона",
        )
    try:
        region = await crud_region.acquire_editing_lock(
            db,
            region_id=region_id,
            user=cast(UserProtocol, session),
        )
    except RegionNotFoundError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except RegionEditingLockedError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED, detail=str(exc)
        ) from exc
    except Exception as exc:
        await db.rollback()
        logger.error(
            "Ошибка захвата блокировки региона %s: %s", region_id, str(exc), exc_info=True
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка захвата блокировки",
        ) from exc
    await db.commit()
    await db.refresh(region)
    return ApiResponse(
        success=True,
        message="Блокировка захвачена",
        data=SalesRegionResponseSchema.model_validate(region),
    )


@router.delete(
    "/{region_id}/lock",
    response_model=ApiResponse[SalesRegionResponseSchema],
    operation_id="releaseRegionLockSalesRegionsRegionIdLockDelete",
)
async def release_region_lock(
    region_id: uuid.UUID,
    db: DBSession,
    session: CurrentUser,
) -> ApiResponse[SalesRegionResponseSchema]:
    """Освобождение пессимистической блокировки редактирования."""
    try:
        region = await crud_region.release_editing_lock(
            db,
            region_id=region_id,
            user=cast(UserProtocol, session),
        )
    except RegionNotFoundError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except RegionEditingLockedError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED, detail=str(exc)
        ) from exc
    except Exception as exc:
        await db.rollback()
        logger.error(
            "Ошибка освобождения блокировки региона %s: %s", region_id, str(exc), exc_info=True
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка освобождения блокировки",
        ) from exc
    await db.commit()
    await db.refresh(region)
    return ApiResponse(
        success=True,
        message="Блокировка освобождена",
        data=SalesRegionResponseSchema.model_validate(region),
    )