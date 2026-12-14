import uuid
from pydantic import BaseModel, ConfigDict
from enum import Enum

# ✅ Добавляем Enum для сортировки
class SortOrder(str, Enum):
    asc = "asc"
    desc = "desc"

class DoctypeBaseSchema(BaseModel):
    domain_id: uuid.UUID
    doctype: str
    doctype_name: str
    description: str | None = None
    is_active: bool = True
    apply_or_tags: bool = False
    apply_and_tags: bool = False
    audit_read: bool = False


class DoctypeCreateSchema(DoctypeBaseSchema):
    # ✅ Список ID тенантов для синхронизации M2M (Правило №30)
    tenant_ids: list[uuid.UUID] = []


class DoctypeUpdateSchema(BaseModel):
    domain_id: uuid.UUID | None = None
    doctype: str | None = None
    doctype_name: str | None = None
    description: str | None = None
    is_active: bool | None = None
    tenant_ids: list[uuid.UUID] | None = None
    apply_or_tags: bool | None = None
    apply_and_tags: bool | None = None
    audit_read: bool | None = None


class DoctypeResponseSchema(DoctypeBaseSchema):
    # ✅ Правило №1: Разрешаем чтение из ORM-атрибутов (включая @property)
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID

    # ✅ Правило №33: Обычные поля — Pydantic прочитает их из @property модели
    # НЕ присваиваем значения в @property — они вычисляются автоматически
    domain_name: str | None = None
    tenant_ids: list[uuid.UUID] = []

class DoctypeQueryParams(BaseModel):
    """Query-параметры для получения списка типов документов."""
    skip: int = 0
    limit: int = 100
    search: str | None = None
    # ✅ параметры для фильтровать doctypes
    available_for_tenant_id: uuid.UUID | None = None
    domain_id: uuid.UUID | None = None
    is_active: bool | None = None
    sort_by: str | None = None
    sort_order: SortOrder | None = None