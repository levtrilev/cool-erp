# backend/app/core/audit/service.py
import uuid
from typing import Any, Mapping, List, cast, Dict, Optional
from decimal import Decimal
from sqlalchemy import inspect
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.audit.constants import IGNORED_FIELDS, PRETTY_NAMES
from app.core.audit.models import AccessAuditLog, DataAuditLog
from app.core.audit.formatters import (
    clean_num, format_tags_diff, format_permissions_diff, format_users_diff, format_sections_diff,
    format_lines_string, format_create_value, ITEM_CLASS_NAMES, DOC_STATUS_NAMES, format_tenants_diff
)
from app.core.audit.resolvers import (
    get_users_string, get_sections_string, get_goods_string, get_tenant_string, get_region_string,
    get_company_string, get_currency_string, get_item_type_string, get_domain_string, get_tenants_string
)


async def log_data_create(
    db: AsyncSession, *, tenant_id: uuid.UUID, user_id: uuid.UUID,
    entity_type: str, entity_id: uuid.UUID, entity_name: str | None,
    changes: Mapping[str, Any] | None = None
) -> None:
    formatted_changes: dict[str, dict[str, Optional[str]]] = {}
    if changes:
        for key, value in changes.items():
            if key in IGNORED_FIELDS or value is None or value == []:
                continue
            pretty_key = PRETTY_NAMES.get(key, key)
            formatted_changes[pretty_key] = {
                "old": None,
                "new": await format_create_value(db, key, value)
            }
    if not formatted_changes:
        return
    db.add(DataAuditLog(
        id=uuid.uuid4(), tenant_id=tenant_id, user_id=user_id,
        entity_type=entity_type, entity_id=entity_id, entity_name=entity_name,
        action="create", changes=formatted_changes,
    ))


async def _diff_lines(db: AsyncSession, old_lines: Any, new_lines: Any) -> tuple[Optional[str], Optional[str]]:
    if not old_lines and not new_lines:
        return None, None
    if not old_lines:
        formatted = await format_lines_string(db, new_lines)
        lines = [line.split('. ', 1)[-1] for line in formatted.split("\n") if line]
        return None, "\n".join(lines)
    if not new_lines:
        formatted = await format_lines_string(db, old_lines)
        lines = [line.split('. ', 1)[-1] for line in formatted.split("\n") if line]
        return "\n".join(lines), None

    old_list = cast(List[Any], old_lines)
    new_list = cast(List[Any], new_lines)

    async def _format_item(item: Any, idx: int, marks: List[str]) -> str:
        if isinstance(item, dict):
            item_dict = cast(Dict[str, Any], item)
            goods_id = item_dict.get("goods_id")
            line_no = item_dict.get("line_no")
            line_id = item_dict.get("id")
        else:
            goods_id = getattr(item, "goods_id", None)
            line_no = getattr(item, "line_no", None)
            line_id = getattr(item, "id", None)

        goods_name = await get_goods_string(db, cast(uuid.UUID, goods_id))
        short_id = str(line_no) if line_no else (str(line_id)[:4] if line_id else "")
        id_suffix = f" [ID: {short_id}]" if short_id else ""
        details = f" ({', '.join(marks)})" if marks else ""
        return f"{idx}. {goods_name}{details}{id_suffix}"

    def get_key(item: Any) -> str:
        if isinstance(item, dict):
            item_dict = cast(Dict[str, Any], item)
            return f"{item_dict.get('line_no')}_{item_dict.get('goods_id')}"
        return f"{getattr(item, 'line_no', '')}_{getattr(item, 'goods_id', '')}"

    def get_dec_val(item: Any, field: str) -> Decimal:
        if isinstance(item, dict):
            val = cast(Dict[str, Any], item).get(field)
        else:
            val = getattr(item, field, None)
        if val is None:
            return Decimal("0")
        try:
            return Decimal(str(val))
        except Exception:
            return Decimal("0")

    old_map = {get_key(x): x for x in old_list}
    new_map = {get_key(x): x for x in new_list}

    old_str_lines: List[str] = []
    new_str_lines: List[str] = []
    deleted_lines: List[str] = []
    added_lines: List[str] = []

    for idx, new_item in enumerate(new_list, start=1):
        key = get_key(new_item)
        old_item = old_map.get(key)
        if isinstance(new_item, dict):
            goods_id = cast(Dict[str, Any], new_item).get("goods_id")
        else:
            goods_id = getattr(new_item, "goods_id", None)
        if not goods_id:
            continue

        if old_item is None:
            parts: List[str] = []
            for field, label in [
                ("quantity", "Кол-во"),
                ("price_with_vat", "Цена с НДС"),
                ("discount_percent", "Скидка"),
                ("vat_rate_percent", "НДС"),
            ]:
                val = get_dec_val(new_item, field)
                if val != Decimal("0"):
                    parts.append(f"{label}: {clean_num(val)}")
            line_str = await _format_item(new_item, idx, parts)
            added_lines.append(line_str)
        else:
            old_parts: List[str] = []
            new_parts: List[str] = []
            for field, label in [
                ("quantity", "Кол-во"),
                ("price_with_vat", "Цена с НДС"),
                ("discount_percent", "Скидка"),
                ("vat_rate_percent", "НДС"),
            ]:
                try:
                    old_val = get_dec_val(old_item, field)
                    new_val = get_dec_val(new_item, field)
                    if old_val != new_val:
                        old_parts.append(f"{label}: {clean_num(old_val)}")
                        new_parts.append(f"{label}: {clean_num(new_val)}")
                except Exception:
                    pass
            if old_parts:
                old_str_lines.append(await _format_item(old_item, idx, old_parts))
                new_str_lines.append(await _format_item(new_item, idx, new_parts))

    for idx, old_item in enumerate(old_list, start=1):
        key = get_key(old_item)
        if key not in new_map:
            if isinstance(old_item, dict):
                goods_id = cast(Dict[str, Any], old_item).get("goods_id")
            else:
                goods_id = getattr(old_item, "goods_id", None)
            if goods_id:
                parts: List[str] = []
                for field, label in [
                    ("quantity", "Кол-во"),
                    ("price_with_vat", "Цена с НДС"),
                    ("discount_percent", "Скидка"),
                    ("vat_rate_percent", "НДС"),
                ]:
                    val = get_dec_val(old_item, field)
                    if val != Decimal("0"):
                        parts.append(f"{label}: {clean_num(val)}")
                deleted_lines.append(await _format_item(old_item, idx, parts))

    final_old = old_str_lines + [f"[Удалено] {l}" for l in deleted_lines]
    final_new = new_str_lines + [f"[Добавлено] {l}" for l in added_lines]
    return "\n".join(final_old) if final_old else None, "\n".join(final_new) if final_new else None


async def log_data_update(
    db: AsyncSession, *, tenant_id: uuid.UUID, user_id: uuid.UUID,
    entity_type: str, entity_id: uuid.UUID, entity_name: str | None,
    old_values: Mapping[str, Any], new_values: Mapping[str, Any]
) -> None:
    changes: dict[str, dict[str, Optional[str]]] = {}
    for field, new_value in new_values.items():
        if field in IGNORED_FIELDS or field not in old_values:
            continue
        old_value = old_values[field]

        if field not in ("permissions", "lines"):
            if field in ("user_ids", "section_ids", "tags", "or_tags", "and_tags"):
                old_set = set(old_value) if old_value else set()
                new_set = set(new_value) if new_value else set()
                if old_set == new_set:
                    continue
            else:
                if old_value == new_value:
                    continue

        pretty_key = PRETTY_NAMES.get(field, field)
        old_str: Optional[str] = None
        new_str: Optional[str] = None

        if field == "tenant_id":
            old_str = await get_tenant_string(db, old_value) if old_value else None
            new_str = await get_tenant_string(db, new_value) if new_value else None
        elif field == "tenant_ids":
            old_str, new_str = await format_tenants_diff(db, old_value, new_value)
        elif field == "user_ids":
            old_str, new_str = await format_users_diff(db, old_value, new_value)
        elif field == "section_ids":
            old_str, new_str = await format_sections_diff(db, old_value, new_value)
        elif field == "section_id":
            old_str = await get_sections_string(db, [old_value]) if old_value else None
            new_str = await get_sections_string(db, [new_value]) if new_value else None
        elif field in (
            "serial_tracking", "expiration_tracking", "has_variants",
            "is_customer", "is_supplier", "active", "is_active",
            "audit_read", "apply_or_tags", "apply_and_tags",
        ):
            old_str = "Да" if old_value else "Нет"
            new_str = "Да" if new_value else "Нет"
        elif field == "region_id":
            old_str = await get_region_string(db, old_value) if old_value else None
            new_str = await get_region_string(db, new_value) if new_value else None
        elif field == "domain_id":
            old_str = await get_domain_string(db, old_value) if old_value else None
            new_str = await get_domain_string(db, new_value) if new_value else None
        elif field in ("supplier_id", "customer_id"):
            old_str = await get_company_string(db, old_value) if old_value else None
            new_str = await get_company_string(db, new_value) if new_value else None
        elif field == "manager_id":
            old_str = await get_users_string(db, [old_value]) if old_value else None
            new_str = await get_users_string(db, [new_value]) if new_value else None
        elif field == "currency_id":
            old_str = await get_currency_string(db, old_value) if old_value else None
            new_str = await get_currency_string(db, new_value) if new_value else None
        elif field == "delivery_method":
            methods = {
                "pickup": "Самовывоз",
                "own_transport": "Собственный транспорт",
                "third_party": "Сторонняя организация",
            }
            old_str = methods.get(str(old_value), str(old_value)) if old_value else None
            new_str = methods.get(str(new_value), str(new_value)) if new_value else None
        elif field == "doc_status":
            old_str = DOC_STATUS_NAMES.get(str(old_value), str(old_value)) if old_value else None
            new_str = DOC_STATUS_NAMES.get(str(new_value), str(new_value)) if new_value else None
        elif field == "item_class":
            old_str = ITEM_CLASS_NAMES.get(str(old_value), str(old_value)) if old_value else None
            new_str = ITEM_CLASS_NAMES.get(str(new_value), str(new_value)) if new_value else None
        elif field == "item_type_id":
            old_str = await get_item_type_string(db, old_value) if old_value else None
            new_str = await get_item_type_string(db, new_value) if new_value else None
        elif field in ("author_id", "created_by_user_id"):
            old_str = await get_users_string(db, [old_value]) if old_value else None
            new_str = await get_users_string(db, [new_value]) if new_value else None
        elif field == "permissions":
            old_str, new_str = format_permissions_diff(old_value, new_value)
        elif field in ("tags", "or_tags", "and_tags"):
            old_str, new_str = format_tags_diff(old_value, new_value)
        elif field == "lines":
            old_str, new_str = await _diff_lines(db, old_value, new_value)
        elif isinstance(new_value, list):
            old_list = cast(List[Any], old_value) if old_value else []
            new_list = cast(List[Any], new_value)
            old_str = f"[{len(old_list)} шт.]" if old_list else None
            new_str = f"[{len(new_list)} шт.]" if new_list else None
        else:
            old_str = str(old_value) if old_value is not None else None
            new_str = str(new_value) if new_value is not None else None
            if old_str == "":
                old_str = None
            if new_str == "":
                new_str = None

        if old_str or new_str:
            changes[pretty_key] = {"old": old_str, "new": new_str}

    if not changes:
        return
    db.add(DataAuditLog(
        id=uuid.uuid4(), tenant_id=tenant_id, user_id=user_id,
        entity_type=entity_type, entity_id=entity_id, entity_name=entity_name,
        action="update", changes=changes,
    ))


async def _extract_snapshot(obj: Any) -> dict[str, Any]:
    ignored = {
        "id", "version", "created_at", "updated_at", "created_by_user_id", "updated_by_user_id",
        "deleted_at", "deleted_by_user_id", "editing_by_user_id", "editing_since", "password", "section_names",
    }
    changes: dict[str, Any] = {}

    if hasattr(obj, "__table__"):
        for column in inspect(obj).mapper.column_attrs:
            if column.key in ignored:
                continue
            val = getattr(obj, column.key)
            changes[column.key] = {"old": val, "new": ""}
    elif isinstance(obj, dict):
        for key, val in obj.items():
            if key in ignored:
                continue
            changes[key] = {"old": val, "new": ""}
    elif hasattr(obj, "__dict__"):
        for key, val in obj.__dict__.items():
            if key in ignored or key.startswith("_"):
                continue
            changes[key] = {"old": val, "new": ""}

    return changes


async def log_data_delete_snapshot(
    db: AsyncSession, *, tenant_id: uuid.UUID, user_id: uuid.UUID,
    entity_type: str, entity_id: uuid.UUID, entity_name: str | None,
    obj: Any, extra_changes: dict[str, Any] | None = None
) -> None:
    raw_changes = await _extract_snapshot(obj)
    if extra_changes:
        raw_changes.update(extra_changes)

    formatted_changes: dict[str, dict[str, Optional[str]]] = {}

    for key, val_dict in raw_changes.items():
        old_val = val_dict.get("old")
        pretty_key = PRETTY_NAMES.get(key, key)

        # 1. Спецификация (составная)
        if key == "lines" and isinstance(old_val, list):
            formatted_lines = await format_lines_string(db, old_val)
            lines = [f"[Удалено] {line}" for line in formatted_lines.split("\n") if line]
            formatted_changes[pretty_key] = {"old": "\n".join(lines) if lines else None, "new": None}
            continue

        # 2. Полномочия (составная)
        if key == "permissions" and isinstance(old_val, list):
            lines = []
            for p in old_val:
                if isinstance(p, dict):
                    p_dict = cast(Dict[str, Any], p)
                    dt = str(p_dict.get("doctype_name") or p_dict.get("doctype") or "неизвестно")
                    lines.append(f"[Удалено] {dt}")
                else:
                    lines.append(f"[Удалено] {cast(str, p)}")
            formatted_changes[pretty_key] = {"old": "\n".join(lines) if lines else None, "new": None}
            continue

        # 3. Пользователи / Разделы / Организации (списки UUID) — с [Удалено]
        if key in ("user_ids", "section_ids", "tenant_ids") and isinstance(old_val, list):
            safe_ids = cast(List[uuid.UUID], old_val)
            names: Optional[str]
            if key == "user_ids":
                names = await get_users_string(db, safe_ids)
            elif key == "section_ids":
                names = await get_sections_string(db, safe_ids)
            else:
                names = await get_tenants_string(db, safe_ids)

            if names:
                lines: List[str] = [f"[Удалено] {n}" for n in names.split(", ")]
                formatted_changes[pretty_key] = {"old": "\n".join(lines), "new": None}
            else:
                formatted_changes[pretty_key] = {"old": None, "new": None}
            continue

        # ✅ 4. Теги (списки строк) — с маркером [Удалено] для единообразия
        if key in ("tags", "or_tags", "and_tags") and isinstance(old_val, list):
            lines = [f"[Удалено] {t}" for t in old_val]
            formatted_changes[pretty_key] = {
                "old": "\n".join(lines) if lines else None,
                "new": None,
            }
            continue

        # 5. Статусы (перевод)
        if key == "doc_status" and old_val is not None:
            formatted_old = DOC_STATUS_NAMES.get(str(old_val), str(old_val))
        elif key == "item_class" and old_val is not None:
            formatted_old = ITEM_CLASS_NAMES.get(str(old_val), str(old_val))
        else:
            formatted_old = await format_create_value(db, key, old_val) if old_val is not None else None

        if formatted_old is None and old_val is not None:
            formatted_old = str(old_val)

        formatted_changes[pretty_key] = {"old": formatted_old, "new": None}

    db.add(DataAuditLog(
        id=uuid.uuid4(), tenant_id=tenant_id, user_id=user_id,
        entity_type=entity_type, entity_id=entity_id, entity_name=entity_name,
        action="delete", changes=formatted_changes if formatted_changes else None,
    ))


async def log_access(
    db: AsyncSession, *, tenant_id: uuid.UUID, user_id: uuid.UUID | None,
    action: str, resource: str, status: str = "success",
    ip_address: str | None = None
) -> None:
    db.add(AccessAuditLog(
        id=uuid.uuid4(), tenant_id=tenant_id, user_id=user_id,
        action=action, resource=resource, status=status, ip_address=ip_address,
    ))