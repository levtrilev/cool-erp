"""Реестр обработчиков репликации и базовый класс."""
import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Protocol

from sqlalchemy.ext.asyncio import AsyncSession


class ReplicaHandler(Protocol):
    """Протокол обработчика репликации для домена-получателя."""

    def get_target_table(self) -> str:
        """Имя таблицы реплики в целевом домене."""
        ...

    def get_target_domain(self) -> str:
        """Имя целевого домена."""
        ...

    async def apply(
        self,
        db: AsyncSession,
        payload: dict[str, Any],
        operation: str,
    ) -> None:
        """Применить изменение к реплике."""
        ...

    async def get_replicated_state(
        self,
        db: AsyncSession,
        tenant_id: uuid.UUID | None,
    ) -> dict[uuid.UUID, datetime]:
        """Карта aggregate_id → дата синхронизации реплики (для diff-догона).

        Возвращает только активные реплики (не удалённые): удалённая реплика
        не считается «реплицированной» для активного документа-источника.
        """
        ...


# Глобальный рабочий реестр обработчиков (синхронизируется с активными подписками)
# Ключ: (target_domain, aggregate_type) → ReplicaHandler
REPLICATION_HANDLERS: dict[tuple[str, str], ReplicaHandler] = {}

# Полный каталог обработчиков, зарегистрированных в коде (иммунен к unregister_handler).
# Наполняется существующим register_handler при импорте модулей-получателей.
# Ключ: (target_domain, aggregate_type) → ReplicaHandler
HANDLER_CATALOG: dict[tuple[str, str], ReplicaHandler] = {}


@dataclass
class SyncReport:
    """Результат синхронизации рабочего реестра с активными подписками."""

    # пары, добавленные в рабочий реестр на этой синхронизации
    registered: list[tuple[str, str]] = field(default_factory=list)
    # пары, снятые с рабочего реестра (подписка выключена/отсутствует)
    unregistered: list[tuple[str, str]] = field(default_factory=list)
    # активные подписки, для которых в каталоге нет класса обработчика
    missing_handlers: list[tuple[str, str]] = field(default_factory=list)
    # обработчики каталога, не попавшие в активные подписки
    inactive_handlers: list[tuple[str, str]] = field(default_factory=list)
    # fail-open сработал (таблица подписок пуста/недоступна) — признак для API-сводки
    configuration_error: bool = False


_last_sync_report: SyncReport | None = None


def register_handler(
    target_domain: str,
    aggregate_type: str,
    handler: ReplicaHandler,
) -> None:
    """Зарегистрировать обработчик репликации (в рабочий реестр и в каталог)."""
    key = (target_domain, aggregate_type)
    if key in REPLICATION_HANDLERS:
        raise ValueError(f"Обработчик для {key} уже зарегистрирован")
    REPLICATION_HANDLERS[key] = handler
    HANDLER_CATALOG[key] = handler


def unregister_handler(key: tuple[str, str]) -> None:
    """Снять обработчик с рабочего реестра (каталог сохраняет экземпляр).

    Идемпотентно: отсутствие ключа не является ошибкой.
    """
    REPLICATION_HANDLERS.pop(key, None)


def sync_registry(active_pairs: set[tuple[str, str]]) -> SyncReport:
    """Синхронизировать рабочий реестр с множеством активных пар подписок.

    Обработчики берутся из HANDLER_CATALOG (зарегистрированы в коде при импорте).
    Активная пара без класса обработчика пропускается и попадает в отчёт
    (missing_handlers); обработчик каталога вне активных пар — в inactive_handlers.
    """
    global _last_sync_report

    report = SyncReport()

    for key in sorted(active_pairs):
        handler = HANDLER_CATALOG.get(key)
        if handler is None:
            report.missing_handlers.append(key)
            continue
        if key not in REPLICATION_HANDLERS:
            REPLICATION_HANDLERS[key] = handler
            report.registered.append(key)

    for key in sorted(REPLICATION_HANDLERS):
        if key not in active_pairs:
            del REPLICATION_HANDLERS[key]
            report.unregistered.append(key)

    for key in sorted(HANDLER_CATALOG):
        if key not in active_pairs:
            report.inactive_handlers.append(key)

    _last_sync_report = report
    return report


def get_last_sync_report() -> SyncReport | None:
    """Последний результат синхронизации реестра (None — синхронизации не было)."""
    return _last_sync_report


def get_handler(
    target_domain: str,
    aggregate_type: str,
) -> ReplicaHandler | None:
    """Получить обработчик по ключу."""
    return REPLICATION_HANDLERS.get((target_domain, aggregate_type))


def get_subscribed_domains(aggregate_type: str) -> list[str]:
    """Получить список доменов, подписанных на данный aggregate_type."""
    return [
        domain
        for (domain, agg_type) in REPLICATION_HANDLERS.keys()
        if agg_type == aggregate_type
    ]


class SequenceGapError(Exception):
    """Обнаружен пропуск в последовательности событий (для конечных автоматов)."""
    pass