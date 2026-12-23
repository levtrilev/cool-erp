"""Детерминированный порядок панелей: тай-брейкеры ORDER BY (ТЗ §6.5/§7).

Без тай-брейкера строки с равным created_at возвращаются в порядке, зависящем
от БД (например, seed-подписки одним INSERT), и порядок панелей «плавает»
между refetch'ами. Проверки — инварианты: точные тотальные счётчики зависят
от данных, оставленных другими тестами.
"""
import uuid
from datetime import datetime, timezone

import pytest
import pytest_asyncio
from sqlalchemy import delete, select

from app.core.events.models import (
    CoreOutboxModel,
    CoreReplicationSubscriptionModel,
    CoreReplicationTaskModel,
)

from .conftest import make_subscription, make_task

pytestmark = pytest.mark.asyncio

TIE_TIME = datetime(2026, 1, 1, tzinfo=timezone.utc)


@pytest_asyncio.fixture
async def cleanup(db_session):
    """Удаляет ровно созданное тестом (по id), включая outbox-события задач."""
    holders = {"task_ids": [], "sub_ids": []}
    yield holders
    task_ids: list[uuid.UUID] = holders["task_ids"]
    sub_ids: list[uuid.UUID] = holders["sub_ids"]
    if task_ids:
        ev_stmt = select(CoreReplicationTaskModel.event_id).where(
            CoreReplicationTaskModel.id.in_(task_ids)
        )
        event_ids = (await db_session.execute(ev_stmt)).scalars().all()
        # сначала задачи (их event_id — FK на core_outbox), потом события
        await db_session.execute(
            delete(CoreReplicationTaskModel).where(
                CoreReplicationTaskModel.id.in_(task_ids)
            )
        )
        if event_ids:
            await db_session.execute(
                delete(CoreOutboxModel).where(CoreOutboxModel.id.in_(event_ids))
            )
    if sub_ids:
        await db_session.execute(
            delete(CoreReplicationSubscriptionModel).where(
                CoreReplicationSubscriptionModel.id.in_(sub_ids)
            )
        )
    await db_session.commit()


async def test_subscriptions_tie_order_by_id(client, set_role, db_session, cleanup):
    """Подписки с равным created_at (seed одним INSERT) упорядочены по id:
    ORDER BY created_at, id — порядок панели никогда не меняется."""
    sub_a = await make_subscription(db_session, aggregate_type="tie_a")
    sub_b = await make_subscription(db_session, aggregate_type="tie_b")
    sub_a.created_at = TIE_TIME
    sub_b.created_at = TIE_TIME
    cleanup["sub_ids"].extend([sub_a.id, sub_b.id])
    await db_session.commit()

    set_role("super")
    resp = await client.get("/replication/subscriptions")
    assert resp.status_code == 200
    ids = [s["id"] for s in resp.json()["data"]]
    pos_a, pos_b = ids.index(str(sub_a.id)), ids.index(str(sub_b.id))
    # created_at равен → меньший id раньше
    assert (sub_a.id < sub_b.id) == (pos_a < pos_b)


async def test_tasks_tie_order_by_id_desc(client, set_role, db_session, cleanup):
    """Задачи с равным created_at упорядочены по id desc: новые сверху,
    порядок при равных метках времени детерминирован."""
    now = datetime.now(timezone.utc)
    task_a = await make_task(db_session, aggregate_type="tie_task", created_at=now)
    task_b = await make_task(db_session, aggregate_type="tie_task", created_at=now)
    cleanup["task_ids"].extend([task_a.id, task_b.id])
    await db_session.commit()

    set_role("super")
    resp = await client.get("/replication/tasks")
    assert resp.status_code == 200
    ids = [t["id"] for t in resp.json()["data"]["items"]]
    pos_a, pos_b = ids.index(str(task_a.id)), ids.index(str(task_b.id))
    # created_at равен → больший id раньше (created_at DESC, id DESC)
    assert (task_a.id < task_b.id) == (pos_a > pos_b)


async def test_summary_domains_and_types_sorted(client, set_role, db_session, cleanup):
    """Иерархия сводки: домены отсортированы по имени, типы внутри домена —
    по aggregate_type (порядок строк GROUP BY в БД не гарантирован)."""
    for agg in ("sales_goods", "inv_warehouses"):
        task = await make_task(db_session, aggregate_type=agg)
        cleanup["task_ids"].append(task.id)
    await db_session.commit()

    set_role("super")
    resp = await client.get("/replication/summary")
    assert resp.status_code == 200
    domains = resp.json()["data"]["domains"]
    names = [d["domain"] for d in domains]
    assert names == sorted(names)
    for dom in domains:
        types = [t["aggregate_type"] for t in dom["types"]]
        assert types == sorted(types)
