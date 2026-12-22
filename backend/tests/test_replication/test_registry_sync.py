"""Синхронизация рабочего реестра с подписками (ТЗ §4.1, этап 2 плана):
активные пары → зарегистрированы; выключенные/отсутствующие → сняты;
пустая таблица подписок → fail-open (полный каталог + configuration_error)."""
import pytest
import pytest_asyncio
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import async_sessionmaker

import app.main as main_module
from app.core.events.handlers import (
    HANDLER_CATALOG,
    REPLICATION_HANDLERS,
    get_last_sync_report,
    sync_registry,
)
from app.core.events.models import CoreReplicationSubscriptionModel

pytestmark = pytest.mark.asyncio


@pytest_asyncio.fixture
async def restore_registry():
    """После теста вернуть в рабочий реестр весь каталог (исходное состояние)."""
    yield
    sync_registry(set(HANDLER_CATALOG))


async def test_sync_registers_active_pairs(restore_registry):
    """Активная пара с обработчиком в каталоге → зарегистрирована."""
    key = ("inventory", "sales_goods")
    assert key in HANDLER_CATALOG
    # снимаем пару, чтобы sync заново зарегистрировала её (registered ≠ пустой)
    REPLICATION_HANDLERS.pop(key, None)
    report = sync_registry({key})
    assert key in REPLICATION_HANDLERS
    assert key in report.registered


async def test_sync_unregisters_inactive_pairs(restore_registry):
    """Пара вне активных подписок → снята с рабочего реестра (каталог цел)."""
    key = ("inventory", "sales_goods")
    sync_registry({key})
    report = sync_registry(set())
    assert key not in REPLICATION_HANDLERS
    assert key in report.unregistered
    assert key in HANDLER_CATALOG  # каталог immune к unregister


async def test_sync_missing_handler_reported(restore_registry):
    """Активная подписка без класса обработчика → missing_handlers,
    в рабочий реестр не попадает."""
    key = ("inventory", "no_such_type")
    report = sync_registry({key})
    assert key in report.missing_handlers
    assert key not in REPLICATION_HANDLERS


async def test_fail_open_on_empty_subscriptions(
    monkeypatch, engine, db_session, restore_registry
):
    """Пустая таблица подписок (миграция/seed не применены) → fail-open:
    зарегистрирован полный каталог, configuration_error=True (ТЗ §4.1, этап 2)."""
    await db_session.execute(delete(CoreReplicationSubscriptionModel))
    await db_session.commit()

    # подменяем сессию main на тестовую БД (иначе пойдёт в боевую)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    monkeypatch.setattr(main_module, "async_session", factory)

    await main_module._sync_replication_registry()

    report = get_last_sync_report()
    assert report is not None
    assert report.configuration_error is True
    # fail-open: весь каталог в рабочем реестре
    for key in HANDLER_CATALOG:
        assert key in REPLICATION_HANDLERS
