"""Роутер интерфейса администратора репликации (ТЗ replication_admin_ui_1.0 §7).

Правило №31: flush/изменения — в admin_service, commit — здесь (в роутере).
Все мутации логируются через core/audit (log_access).
Маппинг ошибок сервиса: ConflictError→409, PermissionError→403,
LookupError→404, ValueError→422.
"""
import logging
import uuid
from datetime import datetime
from typing import NoReturn

from fastapi import APIRouter, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit.service import log_access
from app.core.auth.dependencies import AdminOrSuperUser, DBSession, SuperAdminUser
from app.core.events.admin_service import ConflictError, admin_service
from app.core.events.backfill import get_backfill_provider, run_backfill
from app.core.events.schemas import (
    CatchUpResponseSchema,
    CatchUpSchema,
    PauseCreateSchema,
    PauseResponseSchema,
    ReplicationSummarySchema,
    StopSubscriptionResponseSchema,
    SubscriptionCreateSchema,
    SubscriptionOptionSchema,
    SubscriptionResponseSchema,
    SubscriptionUpdateSchema,
    TaskItemSchema,
)
from app.core.schemas import ApiResponse, PaginatedResponse
from app.core.users.models import UserModel as User

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/replication", tags=["Replication admin"])

# Ресурс для аудита (единое имя для всех мутаций интерфейса)
_AUDIT_RESOURCE = "replication-admin"


async def _audit(
    db: AsyncSession,
    user: User,
    action: str,
) -> None:
    """Запись факта мутации в AccessAuditLog (без commit — коммитит роутер)."""
    await log_access(
        db,
        tenant_id=user.tenant_id,
        user_id=user.id,
        action=action,
        resource=_AUDIT_RESOURCE,
        status="success",
    )


def _raise_http(exc: Exception) -> NoReturn:
    """Маппинг доменных ошибок сервиса в HTTP-коды (ТЗ §7)."""
    if isinstance(exc, ConflictError):
        detail: dict[str, object] = {"message": str(exc)}
        if exc.dependencies:
            detail["dependencies"] = exc.dependencies
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=detail,
        )
    if isinstance(exc, PermissionError):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc))
    if isinstance(exc, LookupError):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    if isinstance(exc, ValueError):
        raise HTTPException(status_code=422, detail=str(exc))
    raise exc


# ============================================================
# Сводка + иерархия
# ============================================================

@router.get("/summary", operation_id="get_summary_replication_summary_get",  response_model=ApiResponse[ReplicationSummarySchema])
async def get_summary(
    request: Request,
    user: AdminOrSuperUser,
    db: DBSession,
    tenant_id: uuid.UUID | None = Query(None),
    period_from: datetime | None = Query(None),
    period_to: datetime | None = Query(None),
    incomplete_only: bool = Query(False),
) -> ApiResponse[ReplicationSummarySchema]:
    """Свёртка (свёрнутый режим) + иерархия L1→L2 (развёрнутый режим).

    Админ — принудительный фильтр по своему tenant; суперадмин — любой/все.
    """
    try:
        summary = await admin_service.get_summary(
            db,
            user=user,
            tenant_id=tenant_id,
            period_from=period_from,
            period_to=period_to,
            incomplete_only=incomplete_only,
        )
    except Exception as exc:
        _raise_http(exc)
    return ApiResponse(success=True, message="Сводка репликации получена", data=summary)


# ============================================================
# Задачи (L3)
# ============================================================

@router.get(
    "/tasks",
    response_model=ApiResponse[PaginatedResponse[TaskItemSchema]],
    operation_id="list_tasks_replication_tasks_get",         
)
async def list_tasks(
    user: AdminOrSuperUser,
    db: DBSession,
    tenant_id: uuid.UUID | None = Query(None),
    aggregate_type: str | None = Query(None, max_length=128),
    target_domain: str | None = Query(None, max_length=64),
    task_status: str | None = Query(None, alias="status", max_length=32),
    period_from: datetime | None = Query(None),
    period_to: datetime | None = Query(None),
    incomplete_only: bool = Query(False),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, gt=0, le=1000),
) -> ApiResponse[PaginatedResponse[TaskItemSchema]]:
    """Список задач с фильтрами и пагинацией (комбинируемые фильтры, ТЗ §6.5)."""
    try:
        items, total = await admin_service.get_tasks(
            db,
            user=user,
            tenant_id=tenant_id,
            aggregate_type=aggregate_type,
            target_domain=target_domain,
            status=task_status,
            period_from=period_from,
            period_to=period_to,
            incomplete_only=incomplete_only,
            skip=skip,
            limit=limit,
        )
    except Exception as exc:
        _raise_http(exc)
    paginated = PaginatedResponse(
        items=items,
        total=total,
        page=(skip // limit) + 1,
        size=limit,
    )
    return ApiResponse(success=True, message="Задачи репликации получены", data=paginated)


@router.get(
    "/tasks/{task_id}",
    response_model=ApiResponse[TaskItemSchema],
    operation_id="get_task_replication_tasks__task_id__get",
    
)
async def get_task(
    task_id: uuid.UUID,
    user: AdminOrSuperUser,
    db: DBSession,
) -> ApiResponse[TaskItemSchema]:
    """Карточка задачи; чужая задача для админа — 404 (ТЗ §2.3/§2.6)."""
    try:
        task = await admin_service.get_task(db, task_id=task_id, user=user)
    except Exception as exc:
        _raise_http(exc)
    return ApiResponse(success=True, message="Задача получена", data=task)


# ============================================================
# Подписки
# ============================================================

@router.get(
    "/subscriptions",
    response_model=ApiResponse[list[SubscriptionResponseSchema]],
    operation_id="list_subscriptions_replication_subscriptions_get",  
)
async def list_subscriptions(
    user: AdminOrSuperUser,
    db: DBSession,
) -> ApiResponse[list[SubscriptionResponseSchema]]:
    """Список подписок (просмотр — админ или суперадмин).

    Счётчики «Отставших» и «В реплике» — в tenant-скоупе зрителя.
    """
    try:
        subs = await admin_service.list_subscriptions(db, user=user)
    except Exception as exc:
        _raise_http(exc)
    return ApiResponse(success=True, message="Подписки получены", data=subs)


@router.get(
    "/subscription-options",
    response_model=ApiResponse[list[SubscriptionOptionSchema]],
    operation_id="get_subscription_options_replication_subscription_options_get",   
)
async def get_subscription_options(
    user: SuperAdminUser,
    db: DBSession,
) -> ApiResponse[list[SubscriptionOptionSchema]]:
    """Доступные для запуска пары репликации (ТЗ §4.2).

    Создаёт подписку только суперадмин, поэтому список вариантов также
    выдаётся только суперадмину.
    """
    try:
        options = await admin_service.get_subscription_options(db)
    except Exception as exc:
        _raise_http(exc)
    return ApiResponse(
        success=True,
        message="Варианты репликации получены",
        data=options,
    )


@router.post(
    "/subscriptions",
    response_model=ApiResponse[SubscriptionResponseSchema],
    operation_id="create_subscription_replication_subscriptions_post",
    status_code=status.HTTP_201_CREATED,
)
async def create_subscription(
    request: Request,
    data: SubscriptionCreateSchema,
    user: SuperAdminUser,
    db: DBSession,
) -> ApiResponse[SubscriptionResponseSchema]:
    """Начать репликацию: создать подписку + (backfill=true) diff-догон.

    Управление подписками — только суперадмин (правило №32).
    """
    try:
        schema, need_backfill = await admin_service.create_subscription(
            db, data=data, user=user
        )
        if need_backfill:
            provider = get_backfill_provider(data.aggregate_type)
            if provider is None:
                # подписка создана, но догон невозможен — предупреждаем,
                # catch-up можно выполнить после регистрации провайдера
                logger.warning(
                    "Нет провайдера догона для %s — backfill пропущен",
                    data.aggregate_type,
                )
            else:
                await run_backfill(db, data.aggregate_type, data.target_domain)
        await _audit(db, user, "create")
        await db.commit()
    except Exception as exc:
        _raise_http(exc)
    return ApiResponse(
        success=True, message="Репликация начата", data=schema
    )


@router.patch(
    "/subscriptions/{sub_id}",
    response_model=ApiResponse[SubscriptionResponseSchema],
    operation_id="update_subscription_replication_subscriptions__sub_id__patch",
)
async def update_subscription(
    request: Request,
    sub_id: uuid.UUID,
    data: SubscriptionUpdateSchema,
    user: SuperAdminUser,
    db: DBSession,
) -> ApiResponse[SubscriptionResponseSchema]:
    """Вкл/выкл подписки без удаления строк реплики (ТЗ §4.3)."""
    try:
        schema = await admin_service.update_subscription(db, sub_id=sub_id, data=data)
        await _audit(db, user, "update")
        await db.commit()
    except Exception as exc:
        _raise_http(exc)
    return ApiResponse(success=True, message="Подписка обновлена", data=schema)


@router.delete(
    "/subscriptions/{sub_id}",
    response_model=ApiResponse[StopSubscriptionResponseSchema],
    operation_id="stop_subscription_replication_subscriptions__sub_id__delete",
)
async def stop_subscription(
    request: Request,
    sub_id: uuid.UUID,
    user: SuperAdminUser,
    db: DBSession,
) -> ApiResponse[StopSubscriptionResponseSchema]:
    """Выключить репликацию с удалением данных: FK-проверка → 409 со списком
    зависимостей либо удаление строк реплики + всех задач пары + деактивация."""
    try:
        result = await admin_service.stop_subscription(db, sub_id=sub_id)
        await _audit(db, user, "stop")
        await db.commit()
    except Exception as exc:
        _raise_http(exc)
    return ApiResponse(
        success=True, message="Репликация прекращена", data=result
    )


# ============================================================
# Паузы
# ============================================================

@router.get("/pauses", operation_id="list_pauses_replication_pauses_get",  response_model=ApiResponse[list[PauseResponseSchema]])
async def list_pauses(
    user: AdminOrSuperUser,
    db: DBSession,
    tenant_id: uuid.UUID | None = Query(None),
) -> ApiResponse[list[PauseResponseSchema]]:
    """Список пауз; админ — только свой tenant."""
    try:
        pauses = await admin_service.list_pauses(db, user=user, tenant_id=tenant_id)
    except Exception as exc:
        _raise_http(exc)
    return ApiResponse(success=True, message="Паузы получены", data=pauses)


@router.post(
    "/pauses",
    response_model=ApiResponse[PauseResponseSchema],
    operation_id="create_pause_replication_pauses_post",
    status_code=status.HTTP_201_CREATED,
)
async def create_pause(
    request: Request,
    data: PauseCreateSchema,
    user: AdminOrSuperUser,
    db: DBSession,
) -> ApiResponse[PauseResponseSchema]:
    """Пауза репликации. Админ — tenant из сессии (чужой → 403);
    суперадмин — любой tenant."""
    try:
        pause = await admin_service.create_pause(db, data=data, user=user)
        await _audit(db, user, "pause")
        await db.commit()
    except Exception as exc:
        _raise_http(exc)
    return ApiResponse(success=True, message="Пауза создана", data=pause)


@router.delete("/pauses/{pause_id}", operation_id="delete_pause_replication_pauses__pause_id__delete", response_model=ApiResponse[None])
async def delete_pause(
    request: Request,
    pause_id: uuid.UUID,
    user: AdminOrSuperUser,
    db: DBSession,
) -> ApiResponse[None]:
    """Возобновление (удаление строки паузы). Админ — только свою паузу."""
    try:
        await admin_service.delete_pause(db, pause_id=pause_id, user=user)
        await _audit(db, user, "resume")
        await db.commit()
    except Exception as exc:
        _raise_http(exc)
    return ApiResponse(success=True, message="Пауза снята", data=None)


# ============================================================
# Догон
# ============================================================

@router.post(
    "/catch-up",
    response_model=ApiResponse[CatchUpResponseSchema],
    operation_id="catch_up_replication_catch_up_post",
)
async def catch_up(
    request: Request,
    data: CatchUpSchema,
    user: AdminOrSuperUser,
    db: DBSession,
) -> ApiResponse[CatchUpResponseSchema]:
    """Догон: сброс failed-задач скоупа в pending + diff-догон через run_backfill."""
    try:
        result = await admin_service.catch_up(db, data=data, user=user)
        await _audit(db, user, "catch-up")
        await db.commit()
    except Exception as exc:
        _raise_http(exc)
    return ApiResponse(success=True, message="Догон выполнен", data=result)
