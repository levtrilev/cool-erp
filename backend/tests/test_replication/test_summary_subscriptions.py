"""Иерархия сводки включает типы только с подписками (объединённая панель
«Все подписки репликации», ТЗ §6.2): выключенная или остановленная подписка
(её задачи удалены) должна оставаться видимой и включаемой из интерфейса."""
import uuid

import pytest
from sqlalchemy import delete

from app.core.events.models import (
    CoreOutboxModel,
    CoreReplicationSubscriptionModel,
    CoreReplicationTaskModel,
)

from .conftest import make_subscription, make_task

pytestmark = pytest.mark.asyncio


def _unique_type() -> str:
    """Уникальный aggregate_type — изоляция от данных других тестов."""
    return f"summary_sub_{uuid.uuid4().hex[:10]}"


def _find_type(summary: dict, agg_type: str) -> dict | None:
    for domain in summary["domains"]:
        for t in domain["types"]:
            if t["aggregate_type"] == agg_type:
                return t
    return None


def _domain_of(summary: dict, agg_type: str) -> str | None:
    for domain in summary["domains"]:
        if any(t["aggregate_type"] == agg_type for t in domain["types"]):
            return domain["domain"]
    return None


async def _cleanup(db_session, agg: str) -> None:
    await db_session.execute(
        delete(CoreReplicationTaskModel).where(
            CoreReplicationTaskModel.aggregate_type == agg
        )
    )
    await db_session.execute(
        delete(CoreOutboxModel).where(
            CoreOutboxModel.aggregate_type == agg
        )
    )
    await db_session.execute(
        delete(CoreReplicationSubscriptionModel).where(
            CoreReplicationSubscriptionModel.aggregate_type == agg
        )
    )
    await db_session.commit()


async def test_summary_includes_subscription_without_tasks(
    client, set_role, db_session
):
    """Подписка без задач видна в иерархии: нулевые счётчики, тип вне
    реестра doctypes группируется по source_domain подписки; видна и админу
    (подписки — платформенные сущности, просмотр разрешён всем, ТЗ §2)."""
    agg = _unique_type()
    sub = await make_subscription(
        db_session, aggregate_type=agg, source_domain="sales"
    )
    await db_session.commit()

    try:
        set_role("super")
        resp = await client.get("/replication/summary")
        assert resp.status_code == 200
        summary = resp.json()["data"]

        node = _find_type(summary, agg)
        assert node is not None, (
            "тип с подпиской должен быть в иерархии даже без задач"
        )
        assert node["counts"]["total"] == 0
        assert [s["id"] for s in node["subscriptions"]] == [str(sub.id)]
        assert _domain_of(summary, agg) == "sales"

        set_role("admin_a")
        resp_admin = await client.get("/replication/summary")
        assert resp_admin.status_code == 200
        assert _find_type(resp_admin.json()["data"], agg) is not None
    finally:
        await _cleanup(db_session, agg)


async def test_summary_subscription_survives_task_deletion(
    client, set_role, db_session
):
    """Деструктивный стоп удаляет все задачи пары — тип подписки должен
    остаться в иерархии (иначе подписку нельзя включить обратно из UI)."""
    agg = _unique_type()
    sub = await make_subscription(db_session, aggregate_type=agg)
    await make_task(db_session, aggregate_type=agg, status="pending")
    await db_session.commit()

    try:
        set_role("super")
        summary = (await client.get("/replication/summary")).json()["data"]
        node = _find_type(summary, agg)
        assert node is not None
        assert node["counts"]["total"] == 1

        # имитация деструктивного стопа: удалить все задачи пары
        await db_session.execute(
            delete(CoreReplicationTaskModel).where(
                CoreReplicationTaskModel.aggregate_type == agg
            )
        )
        await db_session.execute(
            delete(CoreOutboxModel).where(
                CoreOutboxModel.aggregate_type == agg
            )
        )
        await db_session.commit()

        summary = (await client.get("/replication/summary")).json()["data"]
        node = _find_type(summary, agg)
        assert node is not None, (
            "подписка должна остаться в иерархии после удаления задач"
        )
        assert node["counts"]["total"] == 0
        assert [s["id"] for s in node["subscriptions"]] == [str(sub.id)]
    finally:
        await _cleanup(db_session, agg)


async def test_summary_includes_deactivated_subscription(
    client, set_role, db_session
):
    """Выключенная подписка (is_active=false) остаётся в иерархии —
    кнопка «Включить» должна быть доступна из интерфейса."""
    agg = _unique_type()
    sub = await make_subscription(
        db_session, aggregate_type=agg, is_active=False
    )
    await db_session.commit()

    try:
        set_role("super")
        summary = (await client.get("/replication/summary")).json()["data"]
        node = _find_type(summary, agg)
        assert node is not None
        assert node["subscriptions"][0]["is_active"] is False
        assert node["subscriptions"][0]["id"] == str(sub.id)
    finally:
        await _cleanup(db_session, agg)