"""Счётчики строки подписки: отстающие записи (diff-догон) и строки реплики.

GET /replication/subscriptions возвращает lagging_count (записи мастера,
которых нет в реплике или которые устарели) и replica_count (активные строки
реплики) в tenant-скоупе зрителя. Проверки — инварианты и дельты, не точные
суммы (данные тестов могут протекать между тестами).
"""
import uuid

import pytest
import pytest_asyncio
from sqlalchemy import delete, text

from app.core.events.models import CoreReplicationSubscriptionModel
from app.modules.inventory.goods_replica.models import InvSalesGoodsReplicaModel
from app.modules.sales.goods.models import SalesGoodsModel

from .conftest import make_replica_row, make_subscription

pytestmark = pytest.mark.asyncio


@pytest_asyncio.fixture
async def cleanup(db_session):
    goods_ids: list[uuid.UUID] = []
    yield goods_ids
    for gid in goods_ids:
        await db_session.execute(
            delete(InvSalesGoodsReplicaModel).where(
                InvSalesGoodsReplicaModel.goods_id == gid
            )
        )
    await db_session.execute(
        text("DELETE FROM sales_goods WHERE name LIKE 'Stats тест %'")
    )
    await db_session.execute(
        delete(CoreReplicationSubscriptionModel).where(
            CoreReplicationSubscriptionModel.aggregate_type.in_(
                ("sales_goods", "test_type")
            )
        )
    )
    await db_session.commit()


def _goods_sub(subs: list[dict], *, aggregate_type: str) -> dict:
    return next(
        s
        for s in subs
        if s["aggregate_type"] == aggregate_type
        and s["target_domain"] == "inventory"
    )


async def test_subscription_stats_admin_scope_diffs(
    client, set_role, repl_env, db_session, cleanup
):
    """Админ видит счётчики своего tenant: новый товар без реплики увеличивает
    lagging_count на 1; новая строка реплики — replica_count на 1."""
    tenant = repl_env["tenant_a"]
    await make_subscription(db_session)
    await db_session.commit()

    set_role("admin_a")
    resp = await client.get("/replication/subscriptions")
    assert resp.status_code == 200
    sub_before = _goods_sub(resp.json()["data"], aggregate_type="sales_goods")
    assert sub_before["lagging_count"] is not None
    assert sub_before["replica_count"] is not None

    # товар мастера без реплики → догон должен будет опубликовать его
    goods_id = uuid.uuid4()
    cleanup.append(goods_id)
    db_session.add(
        SalesGoodsModel(
            id=goods_id,
            name=f"Stats тест {uuid.uuid4().hex[:8]}",
            tenant_id=tenant.id,
            section_id=repl_env["section_a"].id,
            author_id=repl_env["admin_a"].id,
            version=1,
            doc_status="draft",
        )
    )
    await db_session.commit()

    resp = await client.get("/replication/subscriptions")
    sub_after_goods = _goods_sub(resp.json()["data"], aggregate_type="sales_goods")
    assert sub_after_goods["lagging_count"] == sub_before["lagging_count"] + 1

    # активная строка реплики → replica_count увеличивается
    replica_goods_id = uuid.uuid4()
    cleanup.append(replica_goods_id)
    await make_replica_row(
        db_session,
        goods_id=replica_goods_id,
        tenant_id=tenant.id,
        section_id=repl_env["section_a"].id,
        author_id=repl_env["admin_a"].id,
    )
    await db_session.commit()

    resp = await client.get("/replication/subscriptions")
    sub_after_replica = _goods_sub(resp.json()["data"], aggregate_type="sales_goods")
    assert sub_after_replica["replica_count"] == sub_after_goods["replica_count"] + 1


async def test_subscription_stats_without_handler_is_none(
    client, set_role, db_session, cleanup
):
    """Подписка без обработчика в каталоге: lagging_count и replica_count — None
    (счётчики не вычислимы, бейджи скрываются)."""
    await make_subscription(
        db_session,
        aggregate_type="test_type",
        target_domain="test_domain",
    )
    await db_session.commit()

    set_role("super")
    resp = await client.get("/replication/subscriptions")
    assert resp.status_code == 200
    sub = next(
        s
        for s in resp.json()["data"]
        if s["aggregate_type"] == "test_type"
    )
    assert sub["handler_registered"] is False
    assert sub["lagging_count"] is None
    assert sub["replica_count"] is None
