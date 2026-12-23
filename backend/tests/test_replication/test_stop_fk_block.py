"""Выключение репликации с удалением данных (ТЗ §4.4): FK-блок 409 со списком
зависимостей либо удаление строк реплики + всех задач пары + деактивация."""
import uuid

import pytest
import pytest_asyncio
from sqlalchemy import delete, select, text

from app.core.events.models import (
    CoreReplicationSubscriptionModel,
    CoreReplicationTaskModel,
)

from .conftest import make_replica_row, make_subscription, make_task

pytestmark = pytest.mark.asyncio

REPLICA_TABLE = "inv_sales_goods_replica"


@pytest_asyncio.fixture
async def cleanup(db_session):
    yield
    await db_session.execute(text("DROP TABLE IF EXISTS repl_fk_probe"))
    await db_session.execute(
        delete(CoreReplicationTaskModel).where(
            CoreReplicationTaskModel.aggregate_type == "sales_goods",
            CoreReplicationTaskModel.target_domain == "inventory",
        )
    )
    await db_session.execute(
        delete(CoreReplicationTaskModel).where(
            CoreReplicationTaskModel.aggregate_type == "inv_warehouses",
            CoreReplicationTaskModel.target_domain == "sales",
        )
    )
    await db_session.execute(
        delete(CoreReplicationSubscriptionModel).where(
            CoreReplicationSubscriptionModel.aggregate_type == "sales_goods",
            CoreReplicationSubscriptionModel.target_domain == "inventory",
        )
    )
    await db_session.commit()


async def test_stop_blocked_by_fk_409(
    client, set_role, repl_env, db_session, cleanup
):
    """Есть входящая FK-ссылка на реплику → 409 со списком зависимостей,
    ничего не удалено."""
    sub = await make_subscription(db_session)
    task = await make_task(db_session, tenant_id=repl_env["tenant_a"].id)
    await db_session.commit()

    # FK-зависимость другой таблицы на реплику
    await db_session.execute(
        text(
            "CREATE TABLE repl_fk_probe ("
            " id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),"
            f" goods_id uuid REFERENCES public.{REPLICA_TABLE}(goods_id))"
        )
    )
    await db_session.commit()

    set_role("super")
    resp = await client.delete(f"/replication/subscriptions/{sub.id}")
    assert resp.status_code == 409
    detail = resp.json()["detail"]
    deps = detail["dependencies"]
    assert any(d["dependent_table"] == "repl_fk_probe" for d in deps)

    # ничего не удалено (подписка и задача — те же экземпляры сессии)
    assert sub.is_active is True
    assert task.status == "pending"


async def test_stop_clean_deletes_rows_and_all_pair_tasks(
    client, set_role, repl_env, db_session, cleanup
):
    """Чистый случай: строки реплики и все задачи пары удалены, задачи другой
    пары сохранены, подписка деактивирована."""
    section = repl_env["section_a"]
    author = repl_env["admin_a"]

    goods_pending = uuid.uuid4()
    goods_completed = uuid.uuid4()
    await make_replica_row(
        db_session,
        goods_id=goods_pending,
        tenant_id=repl_env["tenant_a"].id,
        section_id=section.id,
        author_id=author.id,
    )
    await make_replica_row(
        db_session,
        goods_id=goods_completed,
        tenant_id=repl_env["tenant_a"].id,
        section_id=section.id,
        author_id=author.id,
    )
    sub = await make_subscription(db_session)
    await make_task(
        db_session, tenant_id=repl_env["tenant_a"].id, status="pending"
    )
    await make_task(
        db_session, tenant_id=repl_env["tenant_a"].id, status="completed"
    )
    other_pair_task = await make_task(
        db_session,
        tenant_id=repl_env["tenant_a"].id,
        aggregate_type="inv_warehouses",
        target_domain="sales",
        target_table="sales_inv_warehouses_replica",
        status="completed",
    )
    await db_session.commit()

    set_role("super")
    resp = await client.delete(f"/replication/subscriptions/{sub.id}")
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["deleted_rows"] == 2
    assert data["deleted_tasks"] == 2

    # подписка деактивирована (тот же экземпляр сессии, что изменил сервис)
    assert sub.is_active is False

    remaining_pair_tasks = (
        await db_session.execute(
            select(CoreReplicationTaskModel).where(
                CoreReplicationTaskModel.aggregate_type == "sales_goods",
                CoreReplicationTaskModel.target_domain == "inventory",
            )
        )
    ).scalars().all()
    assert remaining_pair_tasks == []

    # Задачи другой пары не затронуты выключением своей пары.
    other_pair_task = await db_session.get(
        CoreReplicationTaskModel, other_pair_task.id
    )
    assert other_pair_task is not None
    assert other_pair_task.status == "completed"

    # строки реплики удалены
    rows = (
        await db_session.execute(
            text(
                f"SELECT count(*) FROM public.{REPLICA_TABLE} "
                "WHERE goods_id IN (:a, :b)"
            ),
            {"a": str(goods_pending), "b": str(goods_completed)},
        )
    ).scalar_one()
    assert rows == 0
