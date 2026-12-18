import uuid
from enum import Enum
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

# ✅ Формат тега из ТЗ §6.2: <пространство>:<значение>, без пробелов
TagValue = Annotated[
    str,
    StringConstraints(pattern=r"^[^\s:]+:[^\s:]+$", max_length=128),
]

DocStatusLiteral = Literal[
    "draft", "pending", "approved", "active", "archived"
]


class NoteBaseSchema(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    content: str | None = None


class NoteCreateSchema(NoteBaseSchema):
    section_id: uuid.UUID
    doc_status: DocStatusLiteral = "draft"
    doc_number: str | None = Field(default=None, max_length=64)
    doc_date: date | None = None
    or_tags: list[TagValue] | None = None
    and_tags: list[TagValue] | None = None


class NoteUpdateSchema(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=255)
    content: str | None = None
    section_id: uuid.UUID | None = None
    doc_status: DocStatusLiteral | None = None
    doc_number: str | None = Field(default=None, max_length=64)
    doc_date: date | None = None
    or_tags: list[TagValue] | None = None
    and_tags: list[TagValue] | None = None
    # ✅ Обязательная ожидаемая версия для оптимистической блокировки
    version: int = Field(..., ge=1)


class NoteResponseSchema(BaseModel):
    # ✅ Правило №1: чтение из ORM-атрибутов, включая @property
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    content: str | None = None

    # Контракт доступа (§3.3)
    tenant_id: uuid.UUID
    section_id: uuid.UUID
    author_id: uuid.UUID
    or_tags: list[str] | None = None
    and_tags: list[str] | None = None

    # ✅ ПРАВИЛО №42: Денормализованные имена связанных сущностей для ReferenceSelect
    section_name: str | None = None
    author_name: str | None = None   # ← (для будущего использования)

    # Жизненный цикл
    doc_status: str
    doc_number: str | None = None
    doc_date: date | None = None
    version: int

    editing_by_user_id: uuid.UUID | None = None
    editing_since: datetime | None = None
    is_editing_locked: bool = False

    created_at: datetime
    created_by_user_id: uuid.UUID | None = None
    updated_at: datetime
    updated_by_user_id: uuid.UUID | None = None

    deleted_at: datetime | None = None
    deleted_by_user_id: uuid.UUID | None = None


class NoteSortField(str, Enum):
    """
    Whitelist колонок, разрешённых для сортировки.
    Enum в query-параметре даёт валидацию на уровне FastAPI (422 при
    неизвестном значении) и защищает от SQL-инъекций через sort_by.
    """

    TITLE = "title"
    AUTHOR_NAME = "author_name" 
    DOC_NUMBER = "doc_number"
    DOC_DATE = "doc_date"
    DOC_STATUS = "doc_status"
    SECTION_NAME = "section_name"
    UPDATED_AT = "updated_at"

class NotePositionResponseSchema(BaseModel):
    """Позиция записи в том же наборе, что и список (правило №18 v2).

    position: 0-based индекс; None — запись видима, но вне активных фильтров.
    total: размер отфильтрованного набора.
    """
    position: int | None = Field(default=None, ge=0)
    total: int = Field(..., ge=0)
