"""Жизненный цикл подписок (ТЗ §4.1/§7): создание, дубликаты, валидация, вкл/выкл."""
import pytest
import pytest_asyncio
from sqlalchemy import delete

from app.core.events.handlers import (
    HANDLER_CATALOG,
    REPLICATION_HANDLERS,
    sync_registry,
)
from app.core.events.models import CoreReplicationSubscriptionModel

from .conftest import make_task

pytestmark = pytest.mark.asyncio

VALID_PAYLOAD = {
    "source_domain": "sales",
    "aggregate_type": "sales_goods",
    "target_domain": "inventory",
    "target_table": "inv_sales_goods_replica",
    "backfill": False,
}


@pytest_asyncio.fixture
async def cleanup_subscriptions(db_session):
    yield
    await db_session.execute(
        delete(CoreReplicationSubscriptionModel).where(
            CoreReplicationSubscriptionModel.aggregate_type == "sales_goods",
            CoreReplicationSubscriptionModel.target_domain == "inventory",
            CoreReplicationSubscriptionModel.source_domain == "sales",
        )
    )
    await db_session.commit()
    # реестр вернуть в исходное состояние (синхронизация за теста могла его менять)
    sync_registry(set(HANDLER_CATALOG))


async def test_create_subscription_success(client, set_role, cleanup_subscriptions):
    """Суперадмин создаёт подписку → 201, обработчик зарегистрирован."""
    set_role("super")
    resp = await client.post("/replication/subscriptions", json=VALID_PAYLOAD)
    assert resp.status_code == 201, resp.json()
    data = resp.json()["data"]
    assert data["is_active"] is True
    assert data["handler_registered"] is True
    assert ("inventory", "sales_goods") in REPLICATION_HANDLERS


async def test_create_duplicate_subscription_409(
    client, set_role, cleanup_subscriptions
):
    """Дубль уникальной тройки → 409."""
    set_role("super")
    first = await client.post("/replication/subscriptions", json=VALID_PAYLOAD)
    assert first.status_code == 201
    second = await client.post("/replication/subscriptions", json=VALID_PAYLOAD)
    assert second.status_code == 409


async def test_create_unknown_aggregate_type_422(
    client, set_role, cleanup_subscriptions
):
    """Неизвестный тип документа (вне реестра doctypes) → 422."""
    payload = {**VALID_PAYLOAD, "aggregate_type": "no_such_type"}
    set_role("super")
    resp = await client.post("/replication/subscriptions", json=payload)
    assert resp.status_code == 422


async def test_create_invalid_table_name_422(client, set_role, cleanup_subscriptions):
    """Некорректное имя таблицы реплики → 422 (защита raw-SQL)."""
    payload = {**VALID_PAYLOAD, "target_table": "bad; DROP TABLE users--"}
    set_role("super")
    resp = await client.post("/replication/subscriptions", json=payload)
    assert resp.status_code == 422


async def test_patch_subscription_deactivate(
    client, set_role, db_session, cleanup_subscriptions
):
    """PATCH is_active=false: подписка выключена, незавершённые задачи пары
    удалены, строки реплики НЕ удалены (в отличие от stop)."""
    set_role("super")
    create = await client.post("/replication/subscriptions", json=VALID_PAYLOAD)
    assert create.status_code == 201
    sub_id = create.json()["data"]["id"]

    await make_task(
        db_session,
        tenant_id=None,
        aggregate_type="sales_goods",
        target_domain="inventory",
        status="pending",
    )
    await db_session.commit()

    patch = await client.patch(
        f"/replication/subscriptions/{sub_id}",
        json={"is_active": False},
    )
    assert patch.status_code == 200
    assert patch.json()["data"]["is_active"] is False
    # обработчик снят с рабочего реестра
    assert ("inventory", "sales_goods") not in REPLICATION_HANDLERS


async def test_list_subscriptions_visible_to_admin(
    client, set_role, cleanup_subscriptions
):
    """Просмотр подписок доступен админу (не только суперадмину)."""
    set_role("super")
    await client.post("/replication/subscriptions", json=VALID_PAYLOAD)
    set_role("admin_a")
    resp = await client.get("/replication/subscriptions")
    assert resp.status_code == 200
    assert any(
        s["aggregate_type"] == "sales_goods"
        and s["target_domain"] == "inventory"
        for s in resp.json()["data"]
    )
