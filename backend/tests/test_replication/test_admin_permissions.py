"""Права доступа интерфейса репликации (ТЗ §2.3/§2.6/§7):
рядовой — 403; админ — только свой tenant; суперадмин — всё."""
import pytest
import pytest_asyncio
from sqlalchemy import delete

from app.core.events.models import (
    CoreReplicationPauseModel,
    CoreReplicationSubscriptionModel,
)

from .conftest import make_subscription, make_task


pytestmark = pytest.mark.asyncio


@pytest_asyncio.fixture
async def cleanup_subs(db_session):
    yield
    await db_session.execute(
        delete(CoreReplicationSubscriptionModel).where(
            CoreReplicationSubscriptionModel.aggregate_type == "sales_goods",
            CoreReplicationSubscriptionModel.target_domain == "inventory",
        )
    )
    await db_session.execute(
        delete(CoreReplicationPauseModel).where(
            CoreReplicationPauseModel.aggregate_type == "sales_goods"
        )
    )
    await db_session.commit()


async def test_regular_user_forbidden(client, set_role):
    """Рядовой пользователь (не админ, не суперадмин) — 403 на сводку."""
    set_role("reg")
    resp = await client.get("/replication/summary")
    assert resp.status_code == 403


async def test_regular_user_forbidden_tasks(client, set_role):
    set_role("reg")
    resp = await client.get("/replication/tasks")
    assert resp.status_code == 403


async def test_admin_cannot_use_foreign_tenant_param(client, set_role, repl_env):
    """Админ передаёт чужой tenant_id → 403 (принудительный скоуп с сервера)."""
    set_role("admin_a")
    resp = await client.get(
        "/replication/tasks",
        params={"tenant_id": str(repl_env["tenant_b"].id)},
    )
    assert resp.status_code == 403


async def test_admin_pause_foreign_tenant_forbidden(
    client, set_role, repl_env, db_session, cleanup_subs
):
    """Пауза для чужого tenant админом → 403."""
    await make_subscription(db_session, aggregate_type="sales_goods")
    await db_session.commit()
    set_role("admin_a")
    resp = await client.post(
        "/replication/pauses",
        json={
            "tenant_id": str(repl_env["tenant_b"].id),
            "aggregate_type": "sales_goods",
            "target_domain": "inventory",
        },
    )
    assert resp.status_code == 403


async def test_admin_sees_only_own_tenant_tasks(
    client, set_role, repl_env, db_session
):
    """Список задач админа содержит только задачи его tenant."""
    await make_task(db_session, tenant_id=repl_env["tenant_a"].id)
    await make_task(db_session, tenant_id=repl_env["tenant_a"].id)
    await make_task(db_session, tenant_id=repl_env["tenant_b"].id)
    await db_session.commit()

    set_role("admin_a")
    resp = await client.get("/replication/tasks")
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["total"] == 2
    assert all(
        item["tenant_id"] == str(repl_env["tenant_a"].id) for item in data["items"]
    )


async def test_superuser_sees_all_tenants(client, set_role, repl_env, db_session):
    """Суперадмин видит задачи всех тенантов."""
    await make_task(db_session, tenant_id=repl_env["tenant_a"].id)
    await make_task(db_session, tenant_id=repl_env["tenant_b"].id)
    await db_session.commit()

    set_role("super")
    resp = await client.get("/replication/tasks")
    assert resp.status_code == 200
    assert resp.json()["data"]["total"] >= 2


async def test_superuser_pause_any_tenant(
    client, set_role, repl_env, db_session, cleanup_subs
):
    """Суперадмин создаёт паузу для любого tenant."""
    await make_subscription(db_session, aggregate_type="sales_goods")
    await db_session.commit()
    set_role("super")
    resp = await client.post(
        "/replication/pauses",
        json={
            "tenant_id": str(repl_env["tenant_b"].id),
            "aggregate_type": "sales_goods",
            "target_domain": "inventory",
        },
    )
    assert resp.status_code == 201


async def test_subscription_management_superadmin_only(client, set_role):
    """Управление подписками — только суперадмин (правило №32):
    админ и рядовой — 403."""
    payload = {
        "source_domain": "sales",
        "aggregate_type": "sales_goods",
        "target_domain": "inventory",
        "target_table": "inv_sales_goods_replica",
        "backfill": False,
    }
    set_role("admin_a")
    resp_admin = await client.post("/replication/subscriptions", json=payload)
    assert resp_admin.status_code == 403
    set_role("reg")
    resp_reg = await client.post("/replication/subscriptions", json=payload)
    assert resp_reg.status_code == 403


async def test_admin_task_card_foreign_tenant_404(
    client, set_role, repl_env, db_session
):
    """Карточка чужой задачи для админа — 404 (не 403: «не существует»)."""
    task_b = await make_task(db_session, tenant_id=repl_env["tenant_b"].id)
    await db_session.commit()
    set_role("admin_a")
    resp = await client.get(f"/replication/tasks/{task_b.id}")
    assert resp.status_code == 404
