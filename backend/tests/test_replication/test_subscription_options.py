"""Доступные пары для запуска репликации (ТЗ §4.2, §7).

Список вариантов строится из активных domains/doctypes, каталога обработчиков
и существующих подписок; POST принимает только пары из этого же списка.
"""
import pytest
import pytest_asyncio
from sqlalchemy import delete

from app.core.events.handlers import HANDLER_CATALOG, sync_registry
from app.core.events.models import CoreReplicationSubscriptionModel

pytestmark = pytest.mark.asyncio

VALID_OPTION = {
    "source_domain": "sales",
    "aggregate_type": "sales_goods",
    "target_domain": "inventory",
    "target_table": "inv_sales_goods_replica",
    "backfill": False,
}


@pytest_asyncio.fixture
async def cleanup_subscription(db_session):
    yield
    await db_session.execute(
        delete(CoreReplicationSubscriptionModel).where(
            CoreReplicationSubscriptionModel.source_domain
            == VALID_OPTION["source_domain"],
            CoreReplicationSubscriptionModel.aggregate_type
            == VALID_OPTION["aggregate_type"],
            CoreReplicationSubscriptionModel.target_domain
            == VALID_OPTION["target_domain"],
        )
    )
    await db_session.commit()
    # Вернуть рабочий реестр в исходное состояние для других тестов каталога.
    sync_registry(set(HANDLER_CATALOG))


def _find_option(options: list[dict], source_domain: str, aggregate_type: str):
    return next(
        (
            option
            for option in options
            if option["source_domain"] == source_domain
            and option["aggregate_type"] == aggregate_type
        ),
        None,
    )


async def test_superadmin_gets_available_option(
    client, set_role, cleanup_subscription
):
    """Суперадмин получает вариант с данными обработчика и признаком догона."""
    set_role("super")
    resp = await client.get("/replication/subscription-options")
    assert resp.status_code == 200, resp.json()

    option = _find_option(
        resp.json()["data"],
        VALID_OPTION["source_domain"],
        VALID_OPTION["aggregate_type"],
    )
    assert option is not None
    assert option["target_domain"] == VALID_OPTION["target_domain"]
    assert option["target_table"] == VALID_OPTION["target_table"]
    assert option["doctype_name"]
    assert option["backfill_available"] is True


async def test_existing_subscription_is_excluded(
    client, set_role, cleanup_subscription
):
    """Созданная подписка исчезает из доступных вариантов."""
    set_role("super")
    before = await client.get("/replication/subscription-options")
    assert before.status_code == 200
    assert (
        _find_option(
            before.json()["data"],
            VALID_OPTION["source_domain"],
            VALID_OPTION["aggregate_type"],
        )
        is not None
    )

    created = await client.post("/replication/subscriptions", json=VALID_OPTION)
    assert created.status_code == 201, created.json()

    after = await client.get("/replication/subscription-options")
    assert after.status_code == 200
    assert (
        _find_option(
            after.json()["data"],
            VALID_OPTION["source_domain"],
            VALID_OPTION["aggregate_type"],
        )
        is None
    )


async def test_options_forbidden_for_admin_and_regular_user(
    client, set_role, repl_env, cleanup_subscription
):
    """Варианты создания доступны только суперадмину."""
    set_role("admin_a")
    admin_resp = await client.get("/replication/subscription-options")
    assert admin_resp.status_code == 403

    set_role("reg")
    regular_resp = await client.get("/replication/subscription-options")
    assert regular_resp.status_code == 403


async def test_create_with_wrong_source_domain_422(
    client, set_role, cleanup_subscription
):
    """Домен-источник должен быть владельцем типа документа."""
    set_role("super")
    payload = {**VALID_OPTION, "source_domain": "inventory"}
    resp = await client.post("/replication/subscriptions", json=payload)
    assert resp.status_code == 422, resp.json()


async def test_create_without_target_handler_422(
    client, set_role, cleanup_subscription
):
    """Домен-получатель без обработчика для типа не может быть выбран."""
    set_role("super")
    payload = {**VALID_OPTION, "target_domain": "business_partners"}
    resp = await client.post("/replication/subscriptions", json=payload)
    assert resp.status_code == 422, resp.json()


async def test_create_with_wrong_target_table_422(
    client, set_role, cleanup_subscription
):
    """Таблица реплики должна совпадать с таблицей обработчика."""
    set_role("super")
    payload = {**VALID_OPTION, "target_table": "sales_inv_warehouses_replica"}
    resp = await client.post("/replication/subscriptions", json=payload)
    assert resp.status_code == 422, resp.json()


async def test_create_duplicate_subscription_409(
    client, set_role, cleanup_subscription
):
    """Повторное создание существующей тройки запрещается."""
    set_role("super")
    first = await client.post("/replication/subscriptions", json=VALID_OPTION)
    assert first.status_code == 201, first.json()

    second = await client.post("/replication/subscriptions", json=VALID_OPTION)
    assert second.status_code == 409, second.json()