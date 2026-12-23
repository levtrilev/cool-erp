"""Реплика типов номенклатуры sales_item_types → inventory:
обработчик (apply/delete/get_replicated_state), провайдер догона и
доступность пары в subscription-options."""
import uuid
from datetime import datetime, timezone
from typing import Any, Callable

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.doctypes.models import DoctypeModel
from app.core.domains.models import DomainModel
from app.core.events.backfill import get_backfill_provider
from app.core.events.handlers import get_handler
from app.modules.inventory.item_types_replica.models import (
    InvSalesItemTypeReplicaModel,
)
from app.modules.sales.item_types.models import SalesItemTypeModel

pytestmark = pytest.mark.asyncio

TARGET_DOMAIN = "inventory"
AGGREGATE_TYPE = "sales_item_types"
TARGET_TABLE = "inv_sales_item_types_replica"


@pytest_asyncio.fixture
async def cleanup(
    db_session: AsyncSession,
) -> Any:
    """Удалить созданные тестом строки реплики, источника и doctype."""
    created_replica_ids: list[uuid.UUID] = []
    created_source_ids: list[uuid.UUID] = []
    yield created_replica_ids, created_source_ids
    await db_session.execute(
        delete(InvSalesItemTypeReplicaModel).where(
            InvSalesItemTypeReplicaModel.item_type_id.in_(created_replica_ids)
        )
    )
    await db_session.execute(
        delete(SalesItemTypeModel).where(SalesItemTypeModel.id.in_(created_source_ids))
    )
    await db_session.execute(
        delete(DoctypeModel).where(DoctypeModel.doctype == AGGREGATE_TYPE)
    )
    await db_session.commit()


def _source_payload(
    item_type_id: uuid.UUID,
    repl_env: dict[str, Any],
    *,
    name: str = "Тип номенклатуры",
    or_tags: list[str] | None = None,
    and_tags: list[str] | None = None,
    is_deleted: bool = False,
) -> dict[str, Any]:
    """Payload в формате SalesItemTypeService._publish_event (строки UUID)."""
    return {
        "id": str(item_type_id),
        "name": name,
        "tenant_id": str(repl_env["tenant_a"].id),
        "section_id": str(repl_env["section_a"].id),
        "author_id": str(repl_env["user_reg"].id),
        "or_tags": or_tags if or_tags is not None else ["тип-a"],
        "and_tags": and_tags if and_tags is not None else [],
        "is_deleted": is_deleted,
    }


async def test_handler_registered() -> None:
    """Обработчик зарегистрирован при импорте приложения."""
    handler = get_handler(TARGET_DOMAIN, AGGREGATE_TYPE)
    assert handler is not None
    assert handler.get_target_table() == TARGET_TABLE
    assert handler.get_target_domain() == TARGET_DOMAIN


async def test_apply_upsert_then_update(
    db_session: AsyncSession,
    repl_env: dict[str, Any],
    cleanup: tuple[list[uuid.UUID], list[uuid.UUID]],
) -> None:
    """Upsert создаёт реплику со всеми полями §3.3; повторный upsert обновляет."""
    handler = get_handler(TARGET_DOMAIN, AGGREGATE_TYPE)
    assert handler is not None
    created_replica_ids, _ = cleanup
    item_type_id = uuid.uuid4()
    created_replica_ids.append(item_type_id)

    payload = _source_payload(item_type_id, repl_env, name="Первый")
    await handler.apply(db_session, payload, "upsert")
    await db_session.commit()

    replica = (
        await db_session.execute(
            select(InvSalesItemTypeReplicaModel).where(
                InvSalesItemTypeReplicaModel.item_type_id == item_type_id
            )
        )
    ).scalar_one()
    assert replica.name == "Первый"
    assert replica.tenant_id == repl_env["tenant_a"].id
    assert replica.section_id == repl_env["section_a"].id
    assert replica.author_id == repl_env["user_reg"].id
    assert replica.or_tags == ["тип-a"]
    assert replica.is_deleted is False
    assert replica.replica_version == 1

    # Повторный upsert: имя обновлено, версия инкрементирована
    payload2 = _source_payload(item_type_id, repl_env, name="Второй", or_tags=[])
    await handler.apply(db_session, payload2, "upsert")
    await db_session.commit()

    replica = (
        await db_session.execute(
            select(InvSalesItemTypeReplicaModel).where(
                InvSalesItemTypeReplicaModel.item_type_id == item_type_id
            )
        )
    ).scalar_one()
    assert replica.name == "Второй"
    assert replica.or_tags == []
    assert replica.replica_version == 2


async def test_apply_delete_soft_deletes(
    db_session: AsyncSession,
    repl_env: dict[str, Any],
    cleanup: tuple[list[uuid.UUID], list[uuid.UUID]],
) -> None:
    """Delete помечает реплику удалённой, версия инкрементируется."""
    handler = get_handler(TARGET_DOMAIN, AGGREGATE_TYPE)
    assert handler is not None
    created_replica_ids, _ = cleanup
    item_type_id = uuid.uuid4()
    created_replica_ids.append(item_type_id)

    await handler.apply(db_session, _source_payload(item_type_id, repl_env), "upsert")
    await handler.apply(db_session, _source_payload(item_type_id, repl_env), "delete")
    await db_session.commit()

    replica = (
        await db_session.execute(
            select(InvSalesItemTypeReplicaModel).where(
                InvSalesItemTypeReplicaModel.item_type_id == item_type_id
            )
        )
    ).scalar_one()
    assert replica.is_deleted is True
    assert replica.replica_version == 2


async def test_get_replicated_state_filters(
    db_session: AsyncSession,
    repl_env: dict[str, Any],
    cleanup: tuple[list[uuid.UUID], list[uuid.UUID]],
) -> None:
    """Карта состояния: только активные реплики, с фильтром по тенанту."""
    handler = get_handler(TARGET_DOMAIN, AGGREGATE_TYPE)
    assert handler is not None
    created_replica_ids, _ = cleanup
    id_active = uuid.uuid4()
    id_deleted = uuid.uuid4()
    created_replica_ids.extend([id_active, id_deleted])

    await handler.apply(
        db_session, _source_payload(id_active, repl_env), "upsert"
    )
    await handler.apply(
        db_session, _source_payload(id_deleted, repl_env), "upsert"
    )
    await handler.apply(db_session, _source_payload(id_deleted, repl_env), "delete")
    await db_session.commit()

    state = await handler.get_replicated_state(db_session, None)
    assert id_active in state
    assert id_deleted not in state

    # Фильтр по тенанту: чужой тенант → пустая карта
    state_other = await handler.get_replicated_state(
        db_session, uuid.uuid4()
    )
    assert id_active not in state_other


async def test_backfill_provider_registered_and_iterates(
    db_session: AsyncSession,
    repl_env: dict[str, Any],
    cleanup: tuple[list[uuid.UUID], list[uuid.UUID]],
) -> None:
    """Провайдер догона зарегистрирован; отдаёт только активные строки
    своего домена в формате payload сервиса."""
    provider = get_backfill_provider(AGGREGATE_TYPE)
    assert provider is not None
    assert provider.source_domain == "sales"

    _, created_source_ids = cleanup
    id_1, id_2, id_deleted = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    created_source_ids.extend([id_1, id_2, id_deleted])

    for pk, name in ((id_1, "Тип 1"), (id_2, "Тип 2")):
        db_session.add(
            SalesItemTypeModel(
                id=pk,
                name=name,
                item_class="GOODS",
                tenant_id=repl_env["tenant_a"].id,
                section_id=repl_env["section_a"].id,
                author_id=repl_env["user_reg"].id,
            )
        )
    db_session.add(
        SalesItemTypeModel(
            id=id_deleted,
            name="Удалённый",
            item_class="GOODS",
            tenant_id=repl_env["tenant_a"].id,
            section_id=repl_env["section_a"].id,
            author_id=repl_env["user_reg"].id,
        )
    )
    deleted_row = (
        await db_session.execute(
            select(SalesItemTypeModel).where(SalesItemTypeModel.id == id_deleted)
        )
    ).scalar_one()
    deleted_row.deleted_at = datetime.now(timezone.utc)
    await db_session.commit()

    rows = [
        row
        async for row in provider.iter_rows(db_session, repl_env["tenant_a"].id, 100)
    ]
    ids = {row[0] for row in rows}
    assert ids == {id_1, id_2}

    payload = rows[0][2]
    assert payload["tenant_id"] == str(repl_env["tenant_a"].id)
    assert payload["section_id"] == str(repl_env["section_a"].id)
    assert payload["author_id"] == str(repl_env["user_reg"].id)
    assert payload["is_deleted"] is False
    assert set(payload) == {
        "id",
        "name",
        "tenant_id",
        "section_id",
        "author_id",
        "or_tags",
        "and_tags",
        "is_deleted",
    }


async def test_subscription_option_available(
    client: AsyncClient,
    set_role: Callable[[str], None],
    db_session: AsyncSession,
    cleanup: tuple[list[uuid.UUID], list[uuid.UUID]],
) -> None:
    """Пара доступна для «Начать репликацию»: домен/doctype активны,
    обработчик и провайдер догона есть."""
    sales_domain = (
        await db_session.execute(
            select(DomainModel).where(DomainModel.name == "sales")
        )
    ).scalar_one()
    db_session.add(
        DoctypeModel(
            domain_id=sales_domain.id,
            doctype=AGGREGATE_TYPE,
            doctype_name="Типы номенклатуры",
            is_active=True,
        )
    )
    await db_session.commit()

    set_role("super")
    resp = await client.get("/replication/subscription-options")
    assert resp.status_code == 200, resp.json()

    option = next(
        (
            item
            for item in resp.json()["data"]
            if item["aggregate_type"] == AGGREGATE_TYPE
            and item["target_domain"] == TARGET_DOMAIN
        ),
        None,
    )
    assert option is not None, "пара не доступна в subscription-options"
    assert option["source_domain"] == "sales"
    assert option["target_table"] == TARGET_TABLE
    assert option["backfill_available"] is True