"""Пауза/возобновление и строгий порядок (ТЗ §4.3, §6.4):
paused-задача удерживается как pending, attempts НЕ инкрементируется,
не считается «зависшей»; после возобновления применяется в строгом порядке."""
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from sqlalchemy import delete, select

from app.core.events.admin_service import _stuck_condition
from app.core.events.handlers import REPLICATION_HANDLERS
from app.core.events.models import (
    CoreReplicationPauseModel,
    CoreReplicationSubscriptionModel,
    CoreReplicationTaskModel,
)
from app.core.events.replicator import replicator

from .conftest import (
    TEST_AGGREGATE_TYPE,
    TEST_TARGET_DOMAIN,
    FakeReplicaHandler,
    make_subscription,
    make_task,
)

pytestmark = pytest.mark.asyncio


@pytest_asyncio.fixture
async def fake_handler():
    """Фиктивный обработчик тестовой пары; снимается после теста."""
    handler = FakeReplicaHandler()
    key = (TEST_TARGET_DOMAIN, TEST_AGGREGATE_TYPE)
    REPLICATION_HANDLERS[key] = handler
    yield handler
    REPLICATION_HANDLERS.pop(key, None)


@pytest_asyncio.fixture
async def cleanup(db_session):
    yield
    await db_session.execute(
        delete(CoreReplicationTaskModel).where(
            CoreReplicationTaskModel.aggregate_type == TEST_AGGREGATE_TYPE
        )
    )
    await db_session.execute(
        delete(CoreReplicationPauseModel).where(
            CoreReplicationPauseModel.aggregate_type == TEST_AGGREGATE_TYPE
        )
    )
    await db_session.execute(
        delete(CoreReplicationSubscriptionModel).where(
            CoreReplicationSubscriptionModel.aggregate_type == TEST_AGGREGATE_TYPE
        )
    )
    await db_session.commit()


async def _make_paused_task(
    db_session,
    tenant_id: uuid.UUID,
    *,
    sequence_no: int = 1,
    ordering_key: str | None = None,
    created_at: datetime | None = None,
) -> CoreReplicationTaskModel:
    return await make_task(
        db_session,
        tenant_id=tenant_id,
        aggregate_type=TEST_AGGREGATE_TYPE,
        target_domain=TEST_TARGET_DOMAIN,
        target_table="inv_sales_goods_replica",
        sequence_no=sequence_no,
        ordering_key=ordering_key
        or f"sales:{TEST_AGGREGATE_TYPE}:group-{uuid.uuid4()}",
        created_at=created_at,
    )


async def test_paused_task_held_pending(
    client, set_role, repl_env, db_session, fake_handler, cleanup
):
    """Под паузой: задача остаётся pending, attempts=0, next_retry_at выставлен."""
    tenant = repl_env["tenant_a"]
    await make_subscription(
        db_session,
        aggregate_type=TEST_AGGREGATE_TYPE,
        target_domain=TEST_TARGET_DOMAIN,
    )
    task = await _make_paused_task(db_session, tenant.id)
    await db_session.commit()

    set_role("admin_a")
    pause_resp = await client.post(
        "/replication/pauses",
        json={
            "aggregate_type": TEST_AGGREGATE_TYPE,
            "target_domain": TEST_TARGET_DOMAIN,
        },
    )
    assert pause_resp.status_code == 201

    await replicator._apply_task_by_id(db_session, task.id)
    await db_session.flush()
    await db_session.refresh(task)

    assert task.status == "pending"
    assert task.attempts == 0
    assert task.next_retry_at is not None
    assert fake_handler.applied == []


async def test_paused_task_not_stuck(
    client, repl_env, db_session, fake_handler, cleanup
):
    """Задача под паузой старше порога НЕ считается «зависшей» (ТЗ §6.4)."""
    tenant = repl_env["tenant_a"]
    old = datetime.now(timezone.utc) - timedelta(minutes=120)
    task = await _make_paused_task(db_session, tenant.id, created_at=old)
    await make_subscription(
        db_session,
        aggregate_type=TEST_AGGREGATE_TYPE,
        target_domain=TEST_TARGET_DOMAIN,
    )
    pause = CoreReplicationPauseModel(
        tenant_id=tenant.id,
        aggregate_type=TEST_AGGREGATE_TYPE,
        target_domain=TEST_TARGET_DOMAIN,
    )
    db_session.add(pause)
    await db_session.commit()

    stuck_q = (
        await db_session.execute(
            select(CoreReplicationTaskModel.id).where(
                _stuck_condition(), CoreReplicationTaskModel.id == task.id
            )
        )
    ).first()
    assert stuck_q is None, "задача под паузой не должна считаться зависшей"

    # без паузы та же задача считается зависшей
    await db_session.delete(pause)
    await db_session.commit()
    stuck_q = (
        await db_session.execute(
            select(CoreReplicationTaskModel.id).where(
                _stuck_condition(), CoreReplicationTaskModel.id == task.id
            )
        )
    ).first()
    assert stuck_q is not None


async def test_resume_applies_in_strict_order(
    client, set_role, repl_env, db_session, fake_handler, cleanup
):
    """После снятия паузы задачи применяются в строгом порядке группы:
    seq=1 → seq=2 (seq=2 до seq=1 остаётся waiting)."""
    tenant = repl_env["tenant_a"]
    ordering_key = f"sales:{TEST_AGGREGATE_TYPE}:strict-group"
    task1 = await _make_paused_task(
        db_session, tenant.id, sequence_no=1, ordering_key=ordering_key
    )
    task2 = await _make_paused_task(
        db_session, tenant.id, sequence_no=2, ordering_key=ordering_key
    )
    await make_subscription(
        db_session,
        aggregate_type=TEST_AGGREGATE_TYPE,
        target_domain=TEST_TARGET_DOMAIN,
    )
    pause = CoreReplicationPauseModel(
        tenant_id=tenant.id,
        aggregate_type=TEST_AGGREGATE_TYPE,
        target_domain=TEST_TARGET_DOMAIN,
    )
    db_session.add(pause)
    await db_session.commit()

    # под паузой даже seq=2 удерживается как pending (пауза раньше проверки порядка)
    await replicator._apply_task_by_id(db_session, task2.id)
    await db_session.flush()
    await db_session.refresh(task2)
    assert task2.status == "pending"
    assert task2.attempts == 0

    # снятие паузы через API (админ — своя пауза)
    pauses = (
        await db_session.execute(
            select(CoreReplicationPauseModel).where(
                CoreReplicationPauseModel.tenant_id == tenant.id
            )
        )
    ).scalars().all()
    assert len(pauses) == 1
    set_role("admin_a")
    resp = await client.delete(f"/replication/pauses/{pauses[0].id}")
    assert resp.status_code == 200

    # seq=2 раньше seq=1 → waiting (строгий порядок)
    await replicator._apply_task_by_id(db_session, task2.id)
    await db_session.flush()
    await db_session.refresh(task2)
    assert task2.status == "waiting"
    assert fake_handler.applied == []

    # seq=1 применяется
    await replicator._apply_task_by_id(db_session, task1.id)
    await db_session.flush()
    await db_session.refresh(task1)
    assert task1.status == "completed"
    assert task1.attempts == 1

    # seq=2 теперь готов
    await replicator._apply_task_by_id(db_session, task2.id)
    await db_session.flush()
    await db_session.refresh(task2)
    assert task2.status == "completed"

    # порядок применения = строгому порядку группы
    assert [a["payload"]["id"] for a in fake_handler.applied] == [
        task1.payload["id"],
        task2.payload["id"],
    ]
