"""Репликатор: устойчивость к разрывам sequence_no, строгий порядок,
фиксация waiting-статусов (ТЗ §6.4).

Сценарии:
1. Задача без незавершённых предшественников (разрыв после деструктивной
   остановки) применяется как текущая первая — тупик разрывов устранён.
2. Строгий порядок группы сохраняется: seq=2 ждёт применения seq=1.
3. Перевод pending → waiting фиксируется коммитом (регресс: UPDATE без
   commit откатывался при закрытии сессии).
4. Пауза удерживает задачу как pending даже через _process_tasks.
"""
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import pytest
import pytest_asyncio
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.core.events.handlers import REPLICATION_HANDLERS
from app.core.events.models import (
    CoreReplicationPauseModel,
    CoreReplicationProgressModel,
    CoreReplicationSubscriptionModel,
    CoreReplicationTaskModel,
)
from app.core.events.replicator import Replicator

from .conftest import (
    TEST_AGGREGATE_TYPE,
    TEST_TARGET_DOMAIN,
    FakeReplicaHandler,
    make_task,
)

pytestmark = pytest.mark.asyncio


@pytest_asyncio.fixture
async def fake_handler() -> Any:
    """Фиктивный обработчик тестовой пары; снимается после теста."""
    handler = FakeReplicaHandler()
    key = (TEST_TARGET_DOMAIN, TEST_AGGREGATE_TYPE)
    REPLICATION_HANDLERS[key] = handler
    yield handler
    REPLICATION_HANDLERS.pop(key, None)


@pytest_asyncio.fixture
async def repl(engine: AsyncEngine) -> Replicator:
    """Репликатор с сессиями тестовой БД (инъекция фабрики сессий)."""
    factory = async_sessionmaker(
        engine, class_=AsyncSession, expire_on_commit=False
    )
    return Replicator(session_factory=factory)


@pytest_asyncio.fixture
async def cleanup(db_session: AsyncSession) -> Any:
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
    await db_session.execute(
        delete(CoreReplicationProgressModel).where(
            CoreReplicationProgressModel.consumer_domain == TEST_TARGET_DOMAIN
        )
    )
    await db_session.commit()


async def _make_test_task(db_session: AsyncSession, **kwargs: Any):
    return await make_task(
        db_session,
        aggregate_type=TEST_AGGREGATE_TYPE,
        target_domain=TEST_TARGET_DOMAIN,
        target_table="inv_sales_goods_replica",
        **kwargs,
    )


async def test_gap_task_applied_without_predecessor(
    repl: Replicator,
    db_session: AsyncSession,
    fake_handler: FakeReplicaHandler,
    cleanup: None,
) -> None:
    """Разрыв: seq=2 без предшественников и без progress — применяется.

    Регресс деструктивной остановки: задачи группы удалены, progress и
    счётчик последовательности сохранены — новая задача с seq>1 раньше
    никогда не могла стать готовой (вечный тупик).
    """
    key = f"sales:{TEST_AGGREGATE_TYPE}:gap-{uuid.uuid4()}"
    old = datetime.now(timezone.utc) - timedelta(hours=2)
    task = await _make_test_task(
        db_session, sequence_no=2, ordering_key=key, created_at=old
    )
    await db_session.commit()

    await repl._process_tasks()
    await db_session.refresh(task)

    assert task.status == "completed", (
        f"задача должна быть применена, статус={task.status}"
    )
    assert task.attempts == 1
    assert [a["payload"]["id"] for a in fake_handler.applied] == [
        task.payload["id"]
    ]

    # прогресс группы создан с last_applied = sequence_no задачи
    prog = (
        await db_session.execute(
            select(CoreReplicationProgressModel).where(
                CoreReplicationProgressModel.consumer_domain == TEST_TARGET_DOMAIN,
                CoreReplicationProgressModel.ordering_key == key,
            )
        )
    ).scalar_one_or_none()
    assert prog is not None
    assert prog.last_applied_sequence == 2


async def test_strict_order_across_passes(
    repl: Replicator,
    db_session: AsyncSession,
    fake_handler: FakeReplicaHandler,
    cleanup: None,
) -> None:
    """Строгий порядок: seq=2 не готова, пока seq=1 не применён."""
    key = f"sales:{TEST_AGGREGATE_TYPE}:order-{uuid.uuid4()}"
    t1 = await _make_test_task(db_session, sequence_no=1, ordering_key=key)
    t2 = await _make_test_task(db_session, sequence_no=2, ordering_key=key)
    await db_session.commit()

    # Первый проход: применяется только seq=1
    await repl._process_tasks()
    await db_session.refresh(t1)
    await db_session.refresh(t2)
    assert t1.status == "completed"
    assert t2.status == "pending"
    assert fake_handler.applied == [{"payload": t1.payload, "operation": "upsert"}]

    # Второй проход: seq=2 готов (progress = 1)
    await repl._process_tasks()
    await db_session.refresh(t2)
    assert t2.status == "completed"
    assert [a["payload"]["id"] for a in fake_handler.applied] == [
        t1.payload["id"],
        t2.payload["id"],
    ]


async def test_waiting_mark_committed(
    repl: Replicator,
    db_session: AsyncSession,
    fake_handler: FakeReplicaHandler,
    cleanup: None,
) -> None:
    """Pending → waiting фиксируется в БД (регресс: UPDATE без commit)."""
    key = f"sales:{TEST_AGGREGATE_TYPE}:waiting-{uuid.uuid4()}"
    old = datetime.now(timezone.utc) - timedelta(minutes=30)

    # seq=1 с будущим next_retry_at — не готова (ждёт ретрая)
    t1 = await _make_test_task(
        db_session, sequence_no=1, ordering_key=key, created_at=old
    )
    t1.next_retry_at = datetime.now(timezone.utc) + timedelta(hours=1)
    # seq=2 — незавершённый предшественник (t1), не готова
    t2 = await _make_test_task(
        db_session, sequence_no=2, ordering_key=key, created_at=old
    )
    await db_session.commit()

    # Готовых задач нет → _mark_waiting_tasks должен перевести t2 в waiting
    # и зафиксировать это коммитом
    await repl._process_tasks()
    await db_session.refresh(t1)
    await db_session.refresh(t2)

    assert t2.status == "waiting"
    assert t2.next_retry_at is not None
    assert t1.status == "pending"


async def test_paused_task_held_by_process_tasks(
    repl: Replicator,
    db_session: AsyncSession,
    fake_handler: FakeReplicaHandler,
    cleanup: None,
    repl_env: dict[str, Any],
) -> None:
    """Пауза: задача остаётся pending, attempts=0, не применяется."""
    tenant = repl_env["tenant_a"]
    key = f"sales:{TEST_AGGREGATE_TYPE}:paused-{uuid.uuid4()}"
    task = await _make_test_task(
        db_session,
        tenant_id=tenant.id,
        sequence_no=1,
        ordering_key=key,
        created_at=datetime.now(timezone.utc) - timedelta(hours=2),
    )
    db_session.add(
        CoreReplicationPauseModel(
            tenant_id=tenant.id,
            aggregate_type=TEST_AGGREGATE_TYPE,
            target_domain=TEST_TARGET_DOMAIN,
        )
    )
    await db_session.commit()

    await repl._process_tasks()
    await db_session.refresh(task)

    assert task.status == "pending"
    assert task.attempts == 0
    assert fake_handler.applied == []