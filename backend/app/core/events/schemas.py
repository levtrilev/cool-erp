"""Схемы API интерфейса администратора репликации (ТЗ replication_admin_ui_1.0 §7)."""
import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


# ============================================================
# Схемы запросов
# ============================================================

class SubscriptionCreateSchema(BaseModel):
    """Начать репликацию типа документа домен→домен (ТЗ §7 POST /subscriptions)."""

    source_domain: str = Field(max_length=64)
    aggregate_type: str = Field(max_length=128)
    target_domain: str = Field(max_length=64)
    target_table: str = Field(max_length=128)
    # Автоматический diff-догон существующих записей мастера (ТЗ §12.1)
    backfill: bool = True


class SubscriptionUpdateSchema(BaseModel):
    """Вкл/выкл подписки без удаления данных (ТЗ §7 PATCH /subscriptions/{id})."""

    is_active: bool


class SubscriptionOptionSchema(BaseModel):
    """Доступная для запуска пара репликации (ТЗ §4.2)."""

    source_domain: str
    doctype_name: str
    aggregate_type: str
    target_domain: str
    target_table: str
    backfill_available: bool


class PauseCreateSchema(BaseModel):
    """Пауза репликации для (tenant, тип документа, домен-получатель).

    tenant_id: админ — берётся из сессии (чужой → 403); суперадмин — любой.
    """

    tenant_id: uuid.UUID | None = None
    aggregate_type: str = Field(max_length=128)
    target_domain: str = Field(max_length=64)
    note: str | None = None


class CatchUpSchema(BaseModel):
    """Догон пропущенного: сброс failed + diff-догон (ТЗ §7 POST /catch-up)."""

    aggregate_type: str = Field(max_length=128)
    target_domain: str = Field(max_length=64)
    tenant_id: uuid.UUID | None = None


# ============================================================
# Схемы ответов
# ============================================================

class TaskItemSchema(BaseModel):
    """Карточка задачи (L3) + поля для перехода к документу (ТЗ §6.5).

    Самых данных документа схема не содержит — только aggregate_id/aggregate_type/
    tenant_id для построения ссылки; доступ к документу проверяют его эндпоинты.
    """

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    operation: str
    status: str
    attempts: int
    last_error: str | None
    created_at: datetime
    processed_at: datetime | None
    next_retry_at: datetime | None
    tenant_id: uuid.UUID | None
    aggregate_type: str
    target_domain: str
    target_table: str
    ordering_key: str
    sequence_no: int
    aggregate_id: uuid.UUID | None


class StatusCountsSchema(BaseModel):
    """Количество задач по статусам (+ зависшие/невыполненные, ТЗ §6.1/§6.4)."""

    total: int = 0
    completed: int = 0
    pending: int = 0
    waiting: int = 0
    processing: int = 0
    failed: int = 0
    stuck: int = 0
    incomplete: int = 0


class SubscriptionBriefSchema(BaseModel):
    """Кратко о подписке под типом документа (L2, ТЗ §6.2)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    source_domain: str
    target_domain: str
    target_table: str
    is_active: bool


class TaskTypeSummarySchema(BaseModel):
    """L2 — тип документа: количества по статусам + подписки."""

    aggregate_type: str
    doctype_name: str | None
    counts: StatusCountsSchema
    subscriptions: list[SubscriptionBriefSchema] = []


class DomainSummarySchema(BaseModel):
    """L1 — домен-мастер: количества по статусам + типы документов.

    domain — domains.name; для aggregate_type вне реестра doctypes —
    служебная группа «Не распознанные» (видна суперадмину, ТЗ §6.2).
    """

    domain: str
    counts: StatusCountsSchema
    types: list[TaskTypeSummarySchema] = []


class ReplicationSummarySchema(BaseModel):
    """Свёртка (свёрнутый режим) + иерархия L1→L2 (развёрнутый режим)."""

    counts: StatusCountsSchema
    subscriptions_active: int
    subscriptions_total: int
    pauses_active: int
    configuration_error: bool
    domains: list[DomainSummarySchema] = []


class SubscriptionResponseSchema(BaseModel):
    """Подписка репликации (список/создание/изменение)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    source_domain: str
    aggregate_type: str
    target_domain: str
    target_table: str
    is_active: bool
    created_at: datetime
    updated_at: datetime
    # Есть ли класс обработчика в каталоге (ТЗ §4.1: без класса задачи не создаются)
    handler_registered: bool
    # Счётчики строки подписки (tenant-скоуп зрителя: админ — свой tenant,
    # суперадмин — все тенанты). None — счётчик не вычислим: lagging_count —
    # нет провайдера догона; replica_count — нет обработчика в каталоге.
    lagging_count: int | None = None
    replica_count: int | None = None


class PauseResponseSchema(BaseModel):
    """Пауза репликации."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    tenant_id: uuid.UUID
    aggregate_type: str
    target_domain: str
    paused_at: datetime
    paused_by: uuid.UUID | None
    note: str | None


class StopSubscriptionResponseSchema(BaseModel):
    """Результат прекращения репликации (ТЗ §7 DELETE /subscriptions/{id})."""

    deleted_rows: int
    deleted_tasks: int


class CatchUpResponseSchema(BaseModel):
    """Результат догона (сброс failed + diff-догон)."""

    reset_failed: int
    scanned: int
    published: int
    skipped: int