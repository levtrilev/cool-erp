"""Догон (catch-up): сброс failed-задач + diff-публикация недостающего через outbox."""
import uuid
from datetime import datetime, timezone

import pytest
import pytest_asyncio
from sqlalchemy import delete, select, text

from app.core.events.handlers import HANDLER_CATALOG, REPLICATION_HANDLERS
from app.core.events.models import CoreOutboxModel, CoreReplicationTaskModel
from app.modules.sales.goods.models import SalesGoodsModel

from .conftest import make_task

pytestmark = pytest.mark.asyncio

PAIR = ("inventory", "sales_goods")


@pytest_asyncio.fixture
async def ensure_handler():
    """Гарантирует, что обработчик sales_goods→inventory в рабочем реестре
    (другие тесты могли синхронизировать реестр)."""
    if PAIR not in REPLICATION_HANDLERS and PAIR in HANDLER_CATALOG:
        REPLICATION_HANDLERS[PAIR] = HANDLER_CATALOG[PAIR]
    yield


@pytest_asyncio.fixture
async def cleanup(db_session):
    started = datetime.now(timezone.utc)
    yield
    await db_session.execute(
        delete(CoreOutboxModel).where(
            CoreOutboxModel.event_type == "sales_goods.snapshot",
            CoreOutboxModel.occurred_at >= started,
        )
    )
    await db_session.execute(
        delete(CoreReplicationTaskModel).where(
            CoreReplicationTaskModel.aggregate_type == "sales_goods",
            CoreReplicationTaskModel.target_domain == "inventory",
        )
    )
    await db_session.execute(
        text("DELETE FROM sales_goods WHERE name LIKE 'CatchUp тест %'")
    )
    await db_session.commit()


async def test_catch_up_resets_failed_and_publishes_diff(
    client, set_role, repl_env, db_session, ensure_handler, cleanup
):
    """POST /catch-up: failed-задача скоупа сброшена в pending (attempts=0,
    last_error сохранён); недостающий товар опубликован как *.snapshot."""
    tenant = repl_env["tenant_a"]

    goods_id = uuid.uuid4()
    goods = SalesGoodsModel(
        id=goods_id,
        name=f"CatchUp тест {uuid.uuid4().hex[:8]}",
        tenant_id=tenant.id,
        section_id=repl_env["section_a"].id,
        author_id=repl_env["admin_a"].id,
        version=1,
        doc_status="draft",
    )
    db_session.add(goods)

    task = await make_task(
        db_session,
        tenant_id=tenant.id,
        status="failed",
        attempts=3,
        last_error="boom",
    )
    await db_session.commit()

    set_role("super")
    resp = await client.post(
        "/replication/catch-up",
        json={
            "aggregate_type": "sales_goods",
            "target_domain": "inventory",
            "tenant_id": str(tenant.id),
        },
    )
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["reset_failed"] == 1
    assert data["published"] >= 1
    assert data["scanned"] >= 1

    task_id = task.id
    task_after = (
        await db_session.execute(
            select(CoreReplicationTaskModel).where(
                CoreReplicationTaskModel.id == task_id
            )
        )
    ).scalar_one_or_none()
    assert task_after is not None
    assert task_after.status == "pending"
    assert task_after.attempts == 0
    assert task_after.last_error == "boom"  # сохранён для разбора

    snapshots = (
        await db_session.execute(
            select(CoreOutboxModel).where(
                CoreOutboxModel.event_type == "sales_goods.snapshot",
                CoreOutboxModel.aggregate_id == goods_id,
            )
        )
    ).scalars().all()
    assert len(snapshots) == 1
    # ordering_key как у живых событий — порядок и идемпотентность сохраняются
    assert snapshots[0].ordering_key == f"sales:sales_goods:{goods_id}"


async def test_catch_up_admin_foreign_tenant_403(
    client, set_role, repl_env, ensure_handler
):
    """Админ может догонять только свой tenant (чужой tenant_id → 403)."""
    set_role("admin_a")
    resp = await client.post(
        "/replication/catch-up",
        json={
            "aggregate_type": "sales_goods",
            "target_domain": "inventory",
            "tenant_id": str(repl_env["tenant_b"].id),
        },
    )
    assert resp.status_code == 403


async def test_catch_up_skips_documents_with_inflight_task(
    client, set_role, repl_env, db_session, ensure_handler, cleanup
):
    """Повторный догон не создаёт дублей на один документ: если для документа
    уже есть незавершённая задача пары, snapshot не публикуется (два вызова
    догона подряд — ни одного нового события на этот документ)."""
    tenant = repl_env["tenant_a"]

    goods_id = uuid.uuid4()
    db_session.add(
        SalesGoodsModel(
            id=goods_id,
            name=f"CatchUp тест {uuid.uuid4().hex[:8]}",
            tenant_id=tenant.id,
            section_id=repl_env["section_a"].id,
            author_id=repl_env["admin_a"].id,
            version=1,
            doc_status="draft",
        )
    )
    # Незавершённая задача на этот документ — состояние после первого догона
    await make_task(
        db_session,
        tenant_id=tenant.id,
        status="pending",
        payload={
            "id": str(goods_id),
            "tenant_id": str(tenant.id),
            "is_deleted": False,
        },
    )
    await db_session.commit()

    set_role("super")
    for _ in range(2):
        resp = await client.post(
            "/replication/catch-up",
            json={
                "aggregate_type": "sales_goods",
                "target_domain": "inventory",
                "tenant_id": str(tenant.id),
            },
        )
        assert resp.status_code == 200
        snapshots = (
            await db_session.execute(
                select(CoreOutboxModel).where(
                    CoreOutboxModel.event_type == "sales_goods.snapshot",
                    CoreOutboxModel.aggregate_id == goods_id,
                )
            )
        ).scalars().all()
        assert len(snapshots) == 0, (
            "документ с незавершённой задачей не должен публиковаться повторно"
        )
