import uuid
from pydantic import BaseModel, ConfigDict
from enum import Enum

class DomainSortField(str, Enum):
    # ✅ Используем заглавные буквы, чтобы не конфликтовать со встроенным name
    NAME = "name"
    PREFIX = "prefix"
    IS_ACTIVE = "is_active"
    DESCRIPTION = "description"
    DOCTYPES_COUNT = "doctypes_count"

class DomainSortOrder(str, Enum):
    ASC = "asc"
    DESC = "desc"

class DomainBaseSchema(BaseModel):
    name: str
    description: str | None = None
    prefix: str | None = None
    is_active: bool = True

class DomainCreateSchema(DomainBaseSchema):
    pass


class DomainUpdateSchema(BaseModel):
    name: str | None = None
    description: str | None = None
    prefix: str | None = None
    is_active: bool | None = None


class DomainResponseSchema(DomainBaseSchema):
    # ✅ Правило №1: Разрешаем чтение из ORM-атрибутов (включая @property)
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID

    # ✅ Правило №33: Обычное поле — Pydantic прочитает его из @property модели
    # НЕ присваиваем значение — оно вычисляется автоматически
    doctypes_count: int = 0