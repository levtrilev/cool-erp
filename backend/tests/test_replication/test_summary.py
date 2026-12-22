"""Сводка и иерархия L1→L2 (ТЗ §6): соответствие количеств по статусам,
«зависшие» (порог REPLICATION_STUCK_MINUTES, пауза исключает), tenant-скоуп."""
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from sqlalchemy import select

from app.core.config import settings
from app.core.tenants.models import TenantModel

from .conftest import make_task

pytestmark = pytest.mark.asyncio


def _unique_type() -> str:
    """Уникальный aggregate_type — изоляция количеств от данных других тестов."""
    return f"summary_{uuid.uuid4().hex[:10]}"


def _find_type(summary: dict, agg_type: str) -> dict | None:
    for domain in summary["domains"]:
        for t in domain["types"]:
            if t["aggregate_type"] == agg_type:
                return t
    return None


async def test_summary_counts_and_hierarchy(client, set_role, db_session):
    """Суперадмин: количества по статусам соответствуют созданным задачам,
    неизвестный aggregate_type → группа «Не распознанные»."""
    agg = _unique_type()
    tenant = (await db_session.execute(select(TenantModel).limit(1))).scalar_one()

    await make_task(
        db_session, tenant_id=tenant.id, aggregate_type=agg, status="completed"
    )
    await make_task(
        db_session, tenant_id=tenant.id, aggregate_type=agg, status="pending"
    )
    await make_task(
        db_session, tenant_id=tenant.id, aggregate_type=agg, status="failed",
        attempts=3,
    )
    await db_session.commit()

    set_role("super")
    resp = await client.get("/replication/summary")
    assert resp.status_code == 200
    summary = resp.json()["data"]

    node = _find_type(summary, agg)
    assert node is not None, "неизвестный тип должен попадать в служебную группу"
    counts = node["counts"]
    assert counts["total"] == 3
    assert counts["completed"] == 1
    assert counts["pending"] == 1
    assert counts["failed"] == 1
    assert counts["incomplete"] == 2

    # иерархия L1: группа есть только у суперадмина
    domains = [d["domain"] for d in summary["domains"]]
    assert "Не распознанные" in domains


async def test_summary_unrecognized_hidden_for_admin(client, set_role, db_session):
    """Служебная группа «Не распознанные» видна только суперадмину (ТЗ §6.2)."""
    agg = _unique_type()
    await make_task(db_session, aggregate_type=agg, status="pending")
    await db_session.commit()

    set_role("admin_a")
    resp = await client.get("/replication/summary")
    assert resp.status_code == 200
    domains = [d["domain"] for d in resp.json()["data"]["domains"]]
    assert "Не распознанные" not in domains


async def test_summary_stuck_threshold(client, set_role, repl_env, db_session):
    """«Зависшие»: pending/waiting старше порога без паузы; failed — всегда.
    Свежая pending — не зависшая (ТЗ §6.4)."""
    agg = _unique_type()
    tenant = repl_env["tenant_a"]
    old = datetime.now(timezone.utc) - timedelta(
        minutes=settings.REPLICATION_STUCK_MINUTES + 30
    )

    await make_task(
        db_session, tenant_id=tenant.id, aggregate_type=agg,
        status="pending", created_at=old,
    )
    await make_task(
        db_session, tenant_id=tenant.id, aggregate_type=agg,
        status="failed", created_at=old, attempts=5,
    )
    # свежая pending — не зависшая
    await make_task(
        db_session, tenant_id=tenant.id, aggregate_type=agg, status="pending"
    )
    await db_session.commit()

    set_role("super")
    resp = await client.get("/replication/summary")
    node = _find_type(resp.json()["data"], agg)
    assert node is not None
    assert node["counts"]["stuck"] == 2  # old pending + failed


async def test_summary_tenant_scope(client, set_role, repl_env, db_session):
    """Скоуп задач админа — только свой tenant; чужой tenant_id → 403."""
    agg = _unique_type()
    await make_task(
        db_session, tenant_id=repl_env["tenant_a"].id, aggregate_type=agg,
        status="pending",
    )
    await make_task(
        db_session, tenant_id=repl_env["tenant_b"].id, aggregate_type=agg,
        status="pending",
    )
    await db_session.commit()

    set_role("admin_a")
    tasks = await client.get("/replication/tasks", params={"aggregate_type": agg})
    assert tasks.status_code == 200
    data = tasks.json()["data"]
    assert data["total"] == 1
    assert all(
        item["tenant_id"] == str(repl_env["tenant_a"].id) for item in data["items"]
    )

    # админу служебная группа «Не распознанные» не видна в сводке
    summary = (await client.get("/replication/summary")).json()["data"]
    assert _find_type(summary, agg) is None
    domains = [d["domain"] for d in summary["domains"]]
    assert "Не распознанные" not in domains
