# backend/app/core/tenant/schemas.py
from pydantic import BaseModel, Field
import uuid
from typing import Optional
from enum import Enum


# ==========================================
# ENUMS ДЛЯ СОРТИРОВКИ
# ==========================================
# ✅ Члены enum'а названы не "name"/"description"/"active",
# чтобы не конфликтовать с встроенным Enum.name (Pylance: reportIncompatibleMethodOverride).
# Orval сгенерирует enum с ключами by_name/by_description/by_active,
# а .value будет "name"/"description"/"active" — то, что ждёт SQLAlchemy.
class TenantSortField(str, Enum):
    by_name = "name"
    by_description = "description"
    by_active = "active"


class SortOrder(str, Enum):
    asc = "asc"
    desc = "desc"


# ==========================================
# БАЗОВЫЕ СХЕМЫ
# ==========================================
class TenantBaseSchema(BaseModel):
    """Базовая схема организации (для наследования)"""
    name: str = Field(..., min_length=2, max_length=128)
    description: Optional[str] = Field(None, max_length=255)


# ==========================================
# СХЕМЫ ДЛЯ СОЗДАНИЯ/ОБНОВЛЕНИЯ
# ==========================================
class TenantCreateSchema(TenantBaseSchema):
    """Схема для создания новой организации"""
    active: bool = Field(True, description="Активна ли организация")


class TenantUpdateSchema(BaseModel):
    """Схема для обновления организации (все поля опциональны)"""
    name: Optional[str] = Field(None, min_length=2, max_length=128)
    description: Optional[str] = Field(None, max_length=255)
    active: Optional[bool] = Field(None, description="Активна ли организация")


# ==========================================
# СХЕМЫ ОТВЕТА (используются в response_model)
# ==========================================
class TenantResponseSchema(BaseModel):
    """Схема ответа с данными организации"""
    id: uuid.UUID
    name: str
    active: bool
    description: Optional[str] = None

    model_config = {"from_attributes": True}  # Pydantic v2 стиль