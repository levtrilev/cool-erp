"""backend/app/core/audit/router.py"""

import csv
import logging
from datetime import datetime, time, timedelta
from io import StringIO
from typing import Any, AsyncIterator
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import ColumnElement, and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit.models import AccessAuditLog, DataAuditLog
from app.core.audit.schemas import AuditAccessRead, AuditDataRead
from app.core.auth.dependencies import CurrentUser, DBSession
from app.core.schemas import ApiResponse, PaginatedResponse
from app.core.users.models import UserModel as User

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/audit", tags=["Audit: access logs"])


# ==================================================================
# ПРОВЕРКА ПРАВ
# ==================================================================
def _ensure_audit_access(session: CurrentUser) -> None:
    """Аудит доступен только администратору или суперадмину."""
    if not session.is_superadmin and not session.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Просмотр аудита доступен только администратору или суперадмину",
        )


# ==================================================================
# ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
# ==================================================================
async def _collect_user_emails(
    db: AsyncSession,
    user_ids: set[UUID],
    *,
    tenant_id: UUID | None = None,
) -> dict[UUID, str]:
    """Собирает email по списку user_id одним запросом."""
    if not user_ids:
        return {}
    stmt = select(User.id, User.email).where(User.id.in_(user_ids))
    if tenant_id is not None:
        stmt = stmt.where(User.tenant_id == tenant_id)
    result = await db.execute(stmt)
    return {uid: email for uid, email in result.all()}


async def _fetch_user_emails_for_filter(
    db: AsyncSession,
    filter_conditions: list[ColumnElement[bool]],
    *,
    tenant_id: UUID | None = None,
) -> dict[UUID, str]:
    """Email'ы для всех user_id, попадающих под фильтр (для стриминга)."""
    uid_stmt = (
        select(DataAuditLog.user_id)
        .outerjoin(User, DataAuditLog.user_id == User.id)
        .where(and_(*filter_conditions), DataAuditLog.user_id.is_not(None))
        .distinct()
    )
    uid_result = await db.execute(uid_stmt)
    user_ids = {row[0] for row in uid_result.all()}
    return await _collect_user_emails(db, user_ids, tenant_id=tenant_id)


def _normalize_end_date(end_date: datetime) -> datetime:
    """Нормализует end_date до конца дня (включительно)."""
    if end_date.time() == time.min:
        return end_date + timedelta(days=1)
    return end_date



def _build_audit_filter_conditions(
    *,
    is_superadmin: bool,
    tenant_id: UUID,
    entity_type: str | None,
    action: str | None,
    entity_id: UUID | None,
    user_email: str | None,
    start_date: datetime | None,
    end_date: datetime | None,
    entity_name: str | None = None,
) -> list[ColumnElement[bool]]:
    """Собирает условия фильтрации для DataAuditLog (общая логика)."""
    filter_conditions: list[ColumnElement[bool]] = []
    if not is_superadmin:
        filter_conditions.append(DataAuditLog.tenant_id == tenant_id)

    if entity_type:
        filter_conditions.append(DataAuditLog.entity_type == entity_type)
    if entity_id:
        filter_conditions.append(DataAuditLog.entity_id == entity_id)
    if entity_name:
        filter_conditions.append(DataAuditLog.entity_name.ilike(f"%{entity_name}%"))
    if action:
        filter_conditions.append(DataAuditLog.action == action)
    if user_email:
        filter_conditions.append(User.email.ilike(f"%{user_email}%"))
    if start_date:
        filter_conditions.append(DataAuditLog.created_at >= start_date)
    if end_date:
        filter_conditions.append(
            DataAuditLog.created_at < _normalize_end_date(end_date)
        )
    return filter_conditions


def _get_ru_entity_type(entity_type: str) -> str:
    """Преобразует технический код сущности в русское название для CSV."""
    names = {
        "note": "Заметки",
        "section": "Разделы",
        "user": "Пользователи",
        "role": "Роли",
        "goods": "Товары",
        "warehouse": "Склады",
        "company": "Контрагенты",  
        "region": "Регионы",  
        "sales_order": "Заказы",     
        "tenant": "Организации",
        "doctype": "Типы документов",
        "sales_item_type": "Типы номенклатуры",
        "domain": "Домены", 


    }
    return names.get(entity_type, entity_type)


def _iter_changes_for_csv(changes: dict[str, Any] | None) -> list[tuple[str, str, str]]:
    """Разбирает changes и возвращает список кортежей (Поле, Было, Стало)."""
    if not changes:
        return [("", "", "")]

    rows: list[tuple[str, str, str]] = []
    for field, val in changes.items():
        if isinstance(val, dict):
            val_dict: dict[str, Any] = val
            old_val: str = str(val_dict.get("old") or "")
            new_val: str = str(val_dict.get("new") or "")

            # ✅ Если это поле с переносами или любое другое, где есть маркеры
            if field == "Спецификация" or "\n" in old_val or "\n" in new_val or "[Удалено]" in old_val or "[Добавлено]" in new_val:
                # Разбиваем на строки, даже если переноса нет (для полномочий)
                old_lines: list[str] = old_val.split("\n") if old_val else []
                new_lines: list[str] = new_val.split("\n") if new_val else []

                # 1. Выводим УДАЛЕНИЯ (только из old_lines)
                for line in old_lines:
                    if line.startswith("[Удалено]"):
                        rows.append((str(field), str(line), ""))

                # 2. Выводим ДОБАВЛЕНИЯ (только из new_lines)
                for line in new_lines:
                    if line.startswith("[Добавлено]"):
                        rows.append((str(field), "", str(line)))

                # 3. Выводим ИЗМЕНЕНИЯ (без маркеров)
                def get_name(line: str) -> str:
                    clean = line.replace("[Удалено] ", "").replace("[Добавлено] ", "").strip()
                    return clean.split(" (")[0]

                old_changes = [l for l in old_lines if not l.startswith("[Удалено]")]
                new_changes = [l for l in new_lines if not l.startswith("[Добавлено]")]

                old_map: dict[str, str] = {get_name(l): l for l in old_changes}
                new_map: dict[str, str] = {get_name(l): l for l in new_changes}

                all_names = list(old_map.keys())
                for n in new_map.keys():
                    if n not in all_names:
                        all_names.append(n)

                for name in all_names:
                    o_line = old_map.get(name)
                    n_line = new_map.get(name)
                    if o_line and n_line:
                        rows.append((str(field), str(o_line), str(n_line)))
                    elif o_line:
                        rows.append((str(field), str(o_line), ""))
                    elif n_line:
                        rows.append((str(field), "", str(n_line)))
            else:
                # Обычные поля (без маркеров и переносов)
                rows.append((str(field), str(old_val), str(new_val)))
        else:
            rows.append((str(field), str(val), ""))
    return rows

async def _stream_csv(
    db: AsyncSession,
    filter_conditions: list[ColumnElement[bool]],
    user_emails: dict[UUID, str],
) -> AsyncIterator[str]:
    """Генерирует CSV построчно с колонками Поле, Было, Стало."""
    # Заголовок + BOM
    header_buffer = StringIO()
    header_buffer.write("\ufeff")
    header_writer = csv.writer(header_buffer, delimiter=";")
    # ✅ Добавили колонку "Поле"
    header_writer.writerow(
        ["Дата", "Пользователь", "Тип сущности", "Название объекта", "Действие", "Поле", "Было", "Стало"]
    )
    yield header_buffer.getvalue()

    base_stmt = (
        select(DataAuditLog)
        .outerjoin(User, DataAuditLog.user_id == User.id)
        .where(and_(*filter_conditions))
        .order_by(DataAuditLog.created_at.desc())
    )

    result = await db.stream(base_stmt)
    async for item in result.scalars():
        entity_type_name = _get_ru_entity_type(item.entity_type)
        entity_name = item.entity_name or str(item.entity_id)
        user_email = (user_emails.get(item.user_id) if item.user_id else None) or "Система"
        created_at = item.created_at.strftime("%d.%m.%Y %H:%M:%S")

        # ✅ Разбиваем изменения на строки
        change_rows: list[tuple[str, str, str]] = _iter_changes_for_csv(item.changes)

        # ✅ Для каждого изменения выводим ОТДЕЛЬНУЮ строку в Excel
        for field, old_text, new_text in change_rows:
            row_buffer = StringIO()
            row_writer = csv.writer(row_buffer, delimiter=";")
            row_writer.writerow(
                [
                    created_at,      # ✅ Дата повторяется
                    user_email,      # ✅ Пользователь повторяется
                    entity_type_name,# ✅ Тип повторяется
                    entity_name,     # ✅ Объект повторяется
                    item.action,     # ✅ Действие повторяется
                    field,           # ✅ Поле
                    old_text,        # ✅ Было
                    new_text,        # ✅ Стало
                ]
            )
            yield row_buffer.getvalue()


# ==================================================================
# ЛОГИ ДОСТУПА
# ==================================================================
@router.get(
    "/access",
    response_model=ApiResponse[PaginatedResponse[AuditAccessRead]],
    operation_id="listAccessAudit",          # ✅ фиксированное имя    
)
async def list_access_audit(
    session: CurrentUser,
    db: DBSession,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, gt=0, le=1000),
    # ✅ НОВЫЕ ПАРАМЕТРЫ ДЛЯ ФИЛЬТРАЦИИ
    user_email: str | None = None,
    action: str | None = None,
    status_filter: str | None = Query(None, alias="status"),  # "status" — зарезервированное слово
    start_date: datetime | None = None,
    end_date: datetime | None = None,
) -> ApiResponse[PaginatedResponse[AuditAccessRead]]:
    """Список логов доступа (только админ/суперадмин)."""
    _ensure_audit_access(session)

    is_superadmin = bool(session.is_superadmin)
    tenant_id = session.tenant_id

    # Базовые условия
    filter_conditions: list[ColumnElement[bool]] = []
    if not is_superadmin:
        filter_conditions.append(AccessAuditLog.tenant_id == tenant_id)

    # ✅ Применяем фильтры
    if user_email:
        # Ищем по email пользователя через JOIN
        filter_conditions.append(User.email.ilike(f"%{user_email}%"))
    if action:
        filter_conditions.append(AccessAuditLog.action == action)
    if status_filter:
        filter_conditions.append(AccessAuditLog.status == status_filter)
    if start_date:
        filter_conditions.append(AccessAuditLog.created_at >= start_date)
    if end_date:
        filter_conditions.append(
            AccessAuditLog.created_at < _normalize_end_date(end_date)
        )

    # Считаем total
    count_stmt = (
        select(func.count())
        .select_from(AccessAuditLog)
        .outerjoin(User, AccessAuditLog.user_id == User.id)
        .where(and_(*filter_conditions))
    )
    count_result = await db.execute(count_stmt)
    total: int = count_result.scalar() or 0

    # Получаем данные
    base_stmt = (
        select(AccessAuditLog)
        .outerjoin(User, AccessAuditLog.user_id == User.id)
        .where(and_(*filter_conditions))
        .order_by(AccessAuditLog.created_at.desc())
        .offset(skip)
        .limit(limit)
    )

    result = await db.execute(base_stmt)
    items = result.scalars().all()

    user_ids: list[UUID | None] = [item.user_id for item in items]
    unique_user_ids = {uid for uid in user_ids if uid is not None}
    user_emails = await _collect_user_emails(
        db,
        unique_user_ids,
        tenant_id=None if is_superadmin else tenant_id,
    )

    audit_items = [
        AuditAccessRead(
            id=item.id,
            tenant_id=item.tenant_id,
            user_id=item.user_id,
            user_email=user_emails.get(item.user_id) if item.user_id else None,
            action=item.action,
            resource=item.resource,
            status=item.status,
            ip_address=item.ip_address,
            created_at=item.created_at,
        )
        for item in items
    ]

    paginated = PaginatedResponse(
        items=audit_items,
        total=total,
        page=(skip // limit) + 1,
        size=limit,
    )

    return ApiResponse(
        success=True,
        message="Логи доступа получены",
        data=paginated,
    )

@router.get(
    "/export/access",
    response_class=StreamingResponse,
    operation_id="exportAccessAudit",        # ✅
)
async def export_access_audit(
    session: CurrentUser,
    db: DBSession,
    user_email: str | None = None,
    action: str | None = None,
    status_filter: str | None = Query(None, alias="status"),
    start_date: datetime | None = None,
    end_date: datetime | None = None,
) -> StreamingResponse:
    """Экспорт логов доступа в Excel (стримингом)."""
    _ensure_audit_access(session)

    is_superadmin = bool(session.is_superadmin)
    tenant_id = session.tenant_id

    filter_conditions: list[ColumnElement[bool]] = []
    if not is_superadmin:
        filter_conditions.append(AccessAuditLog.tenant_id == tenant_id)
    if user_email:
        filter_conditions.append(User.email.ilike(f"%{user_email}%"))
    if action:
        filter_conditions.append(AccessAuditLog.action == action)
    if status_filter:
        filter_conditions.append(AccessAuditLog.status == status_filter)
    if start_date:
        filter_conditions.append(AccessAuditLog.created_at >= start_date)
    if end_date:
        filter_conditions.append(
            AccessAuditLog.created_at < _normalize_end_date(end_date)
        )

    # Получаем user_emails для стриминга
    uid_stmt = (
        select(AccessAuditLog.user_id)
        .where(and_(*filter_conditions), AccessAuditLog.user_id.is_not(None))
        .distinct()
    )
    uid_result = await db.execute(uid_stmt)
    user_ids = {row[0] for row in uid_result.all()}
    user_emails = await _collect_user_emails(db, user_ids, tenant_id=None if is_superadmin else tenant_id)

    return StreamingResponse(
        _stream_access_csv(db, filter_conditions, user_emails),
        media_type="text/csv",
        headers={
            "Content-Disposition": "attachment; filename=access_audit.csv",
            "Content-Type": "text/csv; charset=utf-8",
        },
    )


async def _stream_access_csv(
    db: AsyncSession,
    filter_conditions: list[ColumnElement[bool]],
    user_emails: dict[UUID, str],
) -> AsyncIterator[str]:
    """Генерирует CSV для логов доступа."""
    header_buffer = StringIO()
    header_buffer.write("\ufeff")
    header_writer = csv.writer(header_buffer, delimiter=";")
    header_writer.writerow(["Дата", "Пользователь", "Действие", "Статус", "IP"])
    yield header_buffer.getvalue()

    base_stmt = (
        select(AccessAuditLog)
        .outerjoin(User, AccessAuditLog.user_id == User.id)
        .where(and_(*filter_conditions))
        .order_by(AccessAuditLog.created_at.desc())
    )

    result = await db.stream(base_stmt)
    async for item in result.scalars():
        row_buffer = StringIO()
        row_writer = csv.writer(row_buffer, delimiter=";")
        row_writer.writerow([
            item.created_at.strftime("%d.%m.%Y %H:%M:%S"),
            user_emails.get(item.user_id) if item.user_id else "Система",
            item.action,
            item.status,
            item.ip_address or "",
        ])
        yield row_buffer.getvalue()
# ==================================================================
# ЛОГИ ИЗМЕНЕНИЙ ДАННЫХ
# ==================================================================
@router.get(
    "/data",
    response_model=ApiResponse[PaginatedResponse[AuditDataRead]],
    operation_id="listDataAudit",            # ✅
)
async def list_data_audit(
    session: CurrentUser,
    db: DBSession,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, gt=0, le=1000),
    entity_type: str | None = None,
    action: str | None = None,
    entity_id: UUID | None = None,
    user_email: str | None = None,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    entity_name: str | None = None,
) -> ApiResponse[PaginatedResponse[AuditDataRead]]:
    """Список изменений данных с пагинацией (только админ/суперадмин)."""
    _ensure_audit_access(session)

    is_superadmin = bool(session.is_superadmin)
    tenant_id = session.tenant_id

    filter_conditions = _build_audit_filter_conditions(
        is_superadmin=is_superadmin,
        tenant_id=tenant_id,
        entity_type=entity_type,
        action=action,
        entity_id=entity_id,
        user_email=user_email,
        start_date=start_date,
        end_date=end_date,
        entity_name=entity_name,
    )

    count_stmt = (
        select(func.count())
        .select_from(DataAuditLog)
        .outerjoin(User, DataAuditLog.user_id == User.id)
        .where(and_(*filter_conditions))
    )
    count_result = await db.execute(count_stmt)
    total: int = count_result.scalar() or 0

    base_stmt = (
        select(DataAuditLog)
        .outerjoin(User, DataAuditLog.user_id == User.id)
        .where(and_(*filter_conditions))
        .order_by(DataAuditLog.created_at.desc())
        .offset(skip)
        .limit(limit)
    )

    result = await db.execute(base_stmt)
    items = result.scalars().all()

    user_ids: list[UUID | None] = [item.user_id for item in items]
    unique_user_ids = {uid for uid in user_ids if uid is not None}
    user_emails = await _collect_user_emails(
        db,
        unique_user_ids,
        tenant_id=None if is_superadmin else tenant_id,
    )

    audit_items = [
        AuditDataRead(
            id=item.id,
            tenant_id=item.tenant_id,
            user_id=item.user_id,
            user_email=user_emails.get(item.user_id) if item.user_id else None,
            entity_type=item.entity_type,
            entity_id=item.entity_id,
            entity_name=item.entity_name,
            action=item.action,
            changes=item.changes,
            created_at=item.created_at,
        )
        for item in items
    ]

    paginated = PaginatedResponse(
        items=audit_items,
        total=total,
        page=(skip // limit) + 1,
        size=limit,
    )

    return ApiResponse(
        success=True,
        message="Данные аудита получены",
        data=paginated,
    )


# ==================================================================
# ЭКСПОРТ В CSV
# ==================================================================
@router.get(
    "/export/data",
    response_class=StreamingResponse,
    operation_id="exportDataAudit",          # ✅
)
async def export_data_audit(
    session: CurrentUser,
    db: DBSession,
    entity_type: str | None = None,
    action: str | None = None,
    entity_id: UUID | None = None,
    user_email: str | None = None,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    entity_name: str | None = None,
) -> StreamingResponse:
    """Экспорт изменений данных в CSV (стримингом, только админ/суперадмин)."""
    _ensure_audit_access(session)

    is_superadmin = bool(session.is_superadmin)
    tenant_id = session.tenant_id

    filter_conditions = _build_audit_filter_conditions(
        is_superadmin=is_superadmin,
        tenant_id=tenant_id,
        entity_type=entity_type,
        action=action,
        entity_id=entity_id,
        user_email=user_email,
        start_date=start_date,
        end_date=end_date,
        entity_name=entity_name,
    )

    user_emails = await _fetch_user_emails_for_filter(
        db,
        filter_conditions,
        tenant_id=None if is_superadmin else tenant_id,
    )

    return StreamingResponse(
        _stream_csv(db, filter_conditions, user_emails),
        media_type="text/csv",
        headers={
            "Content-Disposition": "attachment; filename=audit.csv",
            "Content-Type": "text/csv; charset=utf-8",
        },
    )