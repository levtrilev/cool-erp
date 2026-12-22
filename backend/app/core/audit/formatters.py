# backend/app/core/audit/formatters.py
import uuid
from typing import Any, List, Dict, Optional, cast
from sqlalchemy.ext.asyncio import AsyncSession

# ✅ Импортируем резолверы
from app.core.audit.resolvers import (
    get_goods_string, get_users_string, get_sections_string,
    get_tenant_string, get_region_string, get_company_string,
    get_currency_string, get_item_type_string, get_roles_string, get_domain_string, get_tenants_string
)

DOC_STATUS_NAMES = {
    "draft": "Черновик",
    "pending": "На утверждении",
    # ✅ Совместимость со старым значением (если где-то ещё используется)
    "on_approval": "На утверждении",
    "approved": "Утвержден",
    "active": "Действует",
    "archived": "Архив",
}
ITEM_CLASS_NAMES = {
    "GOODS": "Товар",
    "SERVICE": "Услуга",
    "LABOR": "Работа",
    "SEMI_FINISHED": "Полуфабрикат",
    "RAW_MATERIAL": "Материал",  
    "BUNDLE": "Набор",
    "PACKAGING": "Тара",
}

def clean_num(val: Any) -> str:
    if val is None: return "0"
    if hasattr(val, "normalize"):
        try:
            res = format(val.normalize(), 'f')
            if res.endswith('.'): res = res[:-1]
            return res
        except Exception: return str(val)
    if isinstance(val, float):
        res = str(val)
        if res.endswith('.0'): res = res[:-2]
        return res
    return str(val)

def format_tags_string(tags: Optional[List[str]]) -> Optional[str]:
    if not tags: return None
    return ", ".join(tags)

def normalize_perms(val: Any) -> List[Dict[str, Any]]:
    if not val or not isinstance(val, list): return []
    res: List[Dict[str, Any]] = []
    for p in cast(List[Any], val):
        if isinstance(p, dict):
            d = cast(Dict[str, Any], p)
            res.append({
                "doctype": d.get("doctype") or "",
                "doctype_name": d.get("doctype_name") or d.get("doctype") or "неизвестно",
                "full_access": bool(d.get("full_access")),
                "author": bool(d.get("author")),
                "reader": bool(d.get("reader")),
                "editor": bool(d.get("editor")),
                "can_delete": bool(d.get("can_delete")),
            })
        else:
            res.append({
                "doctype": getattr(p, "doctype", "") or "",
                "doctype_name": getattr(p, "doctype_name", None) or getattr(p, "doctype", None) or "неизвестно",
                "full_access": bool(getattr(p, "full_access", False)),
                "author": bool(getattr(p, "author", False)),
                "reader": bool(getattr(p, "reader", False)),
                "editor": bool(getattr(p, "editor", False)),
                "can_delete": bool(getattr(p, "can_delete", False)),
            })
    return res

def rights_of(p: Dict[str, Any]) -> set[str]:
    rights: set[str] = set()
    if p["full_access"]: rights.add("Полный")
    if p["author"]: rights.add("Автор")
    if p["reader"]: rights.add("Чтение")
    if p["editor"]: rights.add("Редактор")
    if p["can_delete"]: rights.add("Удаление")
    return rights

def format_tags_diff(old_val: Any, new_val: Any) -> tuple[Optional[str], Optional[str]]:
    old_set: set[str] = set(old_val or [])
    new_set: set[str] = set(new_val or [])
    if old_set == new_set: 
        return None, None
        
    removed = sorted(old_set - new_set)
    added = sorted(new_set - old_set)
    
    old_lines = [f"[Удалено] {t}" for t in removed]
    new_lines = [f"[Добавлено] {t}" for t in added]
    
    old_str = "\n".join(old_lines) if old_lines else None
    new_str = "\n".join(new_lines) if new_lines else None
    
    return old_str, new_str  # ✅ Разделяем старые и новые изменения!

def format_permissions_diff(old_val: Any, new_val: Any) -> tuple[Optional[str], Optional[str]]:
    old_perms = normalize_perms(old_val)
    new_perms = normalize_perms(new_val)

    old_map: Dict[str, set[str]] = {}
    for p in old_perms: old_map[p["doctype_name"]] = rights_of(p)

    new_map: Dict[str, set[str]] = {}
    for p in new_perms: new_map[p["doctype_name"]] = rights_of(p)

    old_lines: List[str] = []
    new_lines: List[str] = []

    all_doctypes = set(old_map.keys()) | set(new_map.keys())

    for dt in all_doctypes:
        old_r = old_map.get(dt, set())
        new_r = new_map.get(dt, set())
        if old_r == new_r: continue
        
        added = new_r - old_r
        removed = old_r - new_r
        
        if removed: old_lines.append(f"[Удалено] {dt} ({', '.join(sorted(removed))})")
        if added: new_lines.append(f"[Добавлено] {dt} ({', '.join(sorted(added))})")

    return ("\n".join(old_lines) if old_lines else None, "\n".join(new_lines) if new_lines else None)

async def format_users_diff(db: AsyncSession, old_ids: Any, new_ids: Any) -> tuple[Optional[str], Optional[str]]:
    old_set: set[Any] = set(old_ids or [])
    new_set: set[Any] = set(new_ids or [])
    if old_set == new_set: return None, None

    removed = old_set - new_set
    added = new_set - old_set

    old_lines: List[str] = []
    new_lines: List[str] = []

    if removed:
        emails = await get_users_string(db, cast(List[uuid.UUID], list(removed)))
        if emails:
            for email in emails.split(", "): old_lines.append(f"[Удалено] {email}")

    if added:
        emails = await get_users_string(db, cast(List[uuid.UUID], list(added)))
        if emails:
            for email in emails.split(", "): new_lines.append(f"[Добавлено] {email}")

    return ("\n".join(old_lines) if old_lines else None, "\n".join(new_lines) if new_lines else None)

async def format_sections_diff(db: AsyncSession, old_ids: Any, new_ids: Any) -> tuple[Optional[str], Optional[str]]:
    old_set: set[Any] = set(old_ids or [])
    new_set: set[Any] = set(new_ids or [])
    if old_set == new_set: return None, None

    removed = old_set - new_set
    added = new_set - old_set

    old_lines: List[str] = []
    new_lines: List[str] = []

    if removed:
        names = await get_sections_string(db, cast(List[uuid.UUID], list(removed)))
        if names:
            for name in names.split(", "): old_lines.append(f"[Удалено] {name}")

    if added:
        names = await get_sections_string(db, cast(List[uuid.UUID], list(added)))
        if names:
            for name in names.split(", "): new_lines.append(f"[Добавлено] {name}")

    return ("\n".join(old_lines) if old_lines else None, "\n".join(new_lines) if new_lines else None)

async def format_lines_string(db: AsyncSession, lines: Any) -> str:
    if not lines or not isinstance(lines, list): return "[]"
    val_lines = cast(List[Any], lines)
    formatted_lines: List[str] = []

    for idx, line in enumerate(val_lines, start=1):
        goods_id = None; qty = None; price = None; discount = None; vat_rate = None; line_no = None; line_id = None

        if isinstance(line, dict):
            line_dict = cast(Dict[str, Any], line)
            goods_id = line_dict.get("goods_id")
            qty = line_dict.get("quantity")
            price = line_dict.get("price_with_vat")
            discount = line_dict.get("discount_percent")
            vat_rate = line_dict.get("vat_rate_percent")
            line_no = line_dict.get("line_no")
            line_id = line_dict.get("id")
        else:
            goods_id = getattr(line, "goods_id", None)
            qty = getattr(line, "quantity", None)
            price = getattr(line, "price_with_vat", None)
            discount = getattr(line, "discount_percent", None)
            vat_rate = getattr(line, "vat_rate_percent", None)
            line_no = getattr(line, "line_no", None)
            line_id = getattr(line, "id", None)

        if goods_id:
            safe_goods_id = cast(uuid.UUID, goods_id)
            goods_name = await get_goods_string(db, safe_goods_id)

            details: List[str] = [f"Кол-во: {clean_num(qty)}", f"Цена с НДС: {clean_num(price)}"]
            try: details.append(f"Скидка: {clean_num(discount)}%")
            except (ValueError, TypeError): pass
            if vat_rate is not None: details.append(f"НДС: {clean_num(vat_rate)}%")

            details_str = ", ".join(details)
            short_id = str(line_no) if line_no else (str(line_id)[:4] if line_id else "")
            id_part = f" [ID: {short_id}]" if short_id else ""

            line_str = f"{idx}. {goods_name} ({details_str}){id_part}"
            formatted_lines.append(line_str)

    return "\n".join(formatted_lines) if formatted_lines else f"[{len(val_lines)} шт.]"

async def format_tenants_diff(db: AsyncSession, old_ids: Any, new_ids: Any) -> tuple[Optional[str], Optional[str]]:
    old_set: set[Any] = set(old_ids or [])
    new_set: set[Any] = set(new_ids or [])
    if old_set == new_set: return None, None

    removed = old_set - new_set
    added = new_set - old_set

    old_lines: List[str] = []
    new_lines: List[str] = []

    if removed:
        names = await get_tenants_string(db, cast(List[uuid.UUID], list(removed)))
        if names:
            for name in names.split(", "): old_lines.append(f"[Удалено] {name}")

    if added:
        names = await get_tenants_string(db, cast(List[uuid.UUID], list(added)))
        if names:
            for name in names.split(", "): new_lines.append(f"[Добавлено] {name}")

    return ("\n".join(old_lines) if old_lines else None, "\n".join(new_lines) if new_lines else None)

async def format_create_value(db: AsyncSession, key: str, value: Any) -> Optional[str]:
    if value is None or value == []: return None
    if key == "tenant_id": return await get_tenant_string(db, value)
    
    if key == "user_ids":
        users_str = await get_users_string(db, cast(List[uuid.UUID], value))
        if users_str: return "\n".join([f"[Добавлено] {u}" for u in users_str.split(", ")])
        return None
    
    if key == "tenant_ids" and isinstance(value, list):
        tenants_str = await get_tenants_string(db, cast(List[uuid.UUID], value))
        if tenants_str:
            # Выводим как список с маркерами, чтобы в аудите было красиво
            return "\n".join([f"[Добавлено] {t}" for t in tenants_str.split(", ")])
        return None
        
    if key == "section_ids":
        sections_str = await get_sections_string(db, cast(List[uuid.UUID], value))
        if sections_str: return "\n".join([f"[Добавлено] {s}" for s in sections_str.split(", ")])
        return None

    if key == "domain_id" and value: 
        return await get_domain_string(db, cast(uuid.UUID, value))

    if key == "role_ids":
        roles_str = await get_roles_string(db, cast(List[uuid.UUID], value))
        if roles_str: return "\n".join([f"[Добавлено] {r}" for r in roles_str.split(", ")])
        return None
        
    if key == "region_id" and value: return await get_region_string(db, cast(uuid.UUID, value))
    if key in ("supplier_id", "customer_id") and value: return await get_company_string(db, cast(uuid.UUID, value))
    if key == "manager_id" and value: return await get_users_string(db, [cast(uuid.UUID, value)])
    if key == "currency_id" and value: return await get_currency_string(db, cast(uuid.UUID, value))
    
    if key == "lines" and isinstance(value, list):
        formatted_lines = await format_lines_string(db, cast(List[Any], value))
        return "\n".join([f"[Добавлено] {line}" for line in formatted_lines.split("\n") if line])

    if key == "delivery_method" and isinstance(value, str):
        methods = {"pickup": "Самовывоз", "own_transport": "Собственный транспорт", "third_party": "Сторонняя организация"}
        return methods.get(value, value)
    if key == "doc_status" and isinstance(value, str): return DOC_STATUS_NAMES.get(value, value)
    if key == "item_class" and isinstance(value, str): return ITEM_CLASS_NAMES.get(value, value)
    if key in ("author_id", "created_by_user_id") and value: return await get_users_string(db, [cast(uuid.UUID, value)])
    if key == "section_id" and value: return await get_sections_string(db, [cast(uuid.UUID, value)])
    if key == "item_type_id" and value: return await get_item_type_string(db, cast(uuid.UUID, value))
    if key in ("tags", "or_tags", "and_tags") and isinstance(value, list): return format_tags_string(cast(List[str], value))

    if key == "permissions" and isinstance(value, list):
        perms = normalize_perms(value)
        res: List[str] = []
        for p in perms:
            rights = rights_of(p)
            if rights: res.append(f"[Добавлено] {p['doctype_name']}: {', '.join(sorted(rights))}")
            else: res.append(f"[Добавлено] {p['doctype_name']}: (нет прав)")
        return "\n".join(res) if res else None 

    if key == "permissions" and isinstance(value, str): return value
    if isinstance(value, bool): return "Да" if value else "Нет"
    return str(value)