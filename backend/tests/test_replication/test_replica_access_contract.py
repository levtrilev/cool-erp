"""Репликация: upsert handler-а реплик копирует полный контракт доступа (§3.3).

Контракт: payload события УЖЕ содержит все 5 полей контракта
(tenant_id, section_id, author_id, or_tags, and_tags) — handler обязан
скопировать их в реплику и перезаписать при каждом следующем событии.
Эталон реализации: regions_replica/handlers.py.
"""
import uuid

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.sections.models import SectionModel, SectionType
from app.core.tenants.models import TenantModel
from app.core.users.models import UserModel
from app.modules.business_partners.regions_replica.handlers import SalesRegionsReplicaHandler
from app.modules.business_partners.regions_replica.models import BpSalesRegionsReplicaModel
from app.modules.inventory.goods_replica.handlers import SalesGoodsReplicaHandler
from app.modules.inventory.goods_replica.models import InvSalesGoodsReplicaModel
from app.modules.sales.warehouses_replica.handlers import InvWarehousesReplicaHandler
from app.modules.sales.warehouses_replica.models import SalesInvWarehousesReplicaModel


async def _make_fk_rows(
    db: AsyncSession,
) -> tuple[TenantModel, SectionModel, UserModel]:
    """FK-строки для реплик: тенант → раздел → автор."""
    tenant = TenantModel(name=f"Тест-Контракт-{uuid.uuid4().hex[:8]}")
    db.add(tenant)
    await db.flush()

    section = SectionModel(
        name=f"Раздел-{uuid.uuid4().hex[:8]}",
        section_type=SectionType.TENANT_DEFAULT,
        tenant_id=tenant.id,
    )
    db.add(section)
    await db.flush()

    user = UserModel(
        name="Автор",
        email=f"contract-{uuid.uuid4().hex[:8]}@test.local",
        password="test-password",
        tenant_id=tenant.id,
    )
    db.add(user)
    await db.flush()

    return tenant, section, user


def _payload(
    row_id: str,
    tenant: TenantModel,
    section: SectionModel,
    user: UserModel,
    or_tags: list[str] | None,
    and_tags: list[str] | None,
) -> dict[str, object]:
    """Payload события по контракту §3.3 (как его публикует _publish_event)."""
    return {
        "id": row_id,
        "name": "Тест",
        "description": None,
        "tenant_id": str(tenant.id),
        "section_id": str(section.id),
        "author_id": str(user.id),
        "or_tags": or_tags,
        "and_tags": and_tags,
        "is_deleted": False,
    }


@pytest.mark.asyncio
async def test_goods_replica_upsert_copies_access_contract(
    db_session: AsyncSession,
) -> None:
    tenant, section, user = await _make_fk_rows(db_session)
    goods_id = uuid.uuid4()

    handler = SalesGoodsReplicaHandler()

    # 1. Создание: все 5 полей контракта скопированы
    await handler.apply(
        db_session,
        _payload(str(goods_id), tenant, section, user, ["tag-or"], ["tag-and"]),
        "upsert",
    )
    await db_session.flush()

    replica = (
        await db_session.execute(
            select(InvSalesGoodsReplicaModel).where(
                InvSalesGoodsReplicaModel.goods_id == goods_id
            )
        )
    ).scalar_one()

    assert replica.tenant_id == tenant.id
    assert replica.section_id == section.id
    assert replica.author_id == user.id
    assert replica.or_tags == ["tag-or"]
    assert replica.and_tags == ["tag-and"]

    # 2. Обновление: контракт перезаписан при каждом событии
    await handler.apply(
        db_session,
        _payload(str(goods_id), tenant, section, user, ["new-or"], None),
        "upsert",
    )
    await db_session.flush()

    assert replica.section_id == section.id
    assert replica.author_id == user.id
    assert replica.or_tags == ["new-or"]
    assert replica.and_tags is None
    assert replica.replica_version == 2


@pytest.mark.asyncio
async def test_warehouses_replica_upsert_copies_access_contract(
    db_session: AsyncSession,
) -> None:
    tenant, section, user = await _make_fk_rows(db_session)
    warehouse_id = uuid.uuid4()

    handler = InvWarehousesReplicaHandler()

    await handler.apply(
        db_session,
        _payload(str(warehouse_id), tenant, section, user, ["tag-or"], ["tag-and"]),
        "upsert",
    )
    await db_session.flush()

    replica = (
        await db_session.execute(
            select(SalesInvWarehousesReplicaModel).where(
                SalesInvWarehousesReplicaModel.warehouse_id == warehouse_id
            )
        )
    ).scalar_one()

    assert replica.tenant_id == tenant.id
    assert replica.section_id == section.id
    assert replica.author_id == user.id
    assert replica.or_tags == ["tag-or"]
    assert replica.and_tags == ["tag-and"]

    await handler.apply(
        db_session,
        _payload(str(warehouse_id), tenant, section, user, None, ["new-and"]),
        "upsert",
    )
    await db_session.flush()

    assert replica.or_tags is None
    assert replica.and_tags == ["new-and"]
    assert replica.replica_version == 2


@pytest.mark.asyncio
async def test_regions_replica_upsert_copies_access_contract(
    db_session: AsyncSession,
) -> None:
    tenant, section, user = await _make_fk_rows(db_session)
    region_id = uuid.uuid4()

    handler = SalesRegionsReplicaHandler()

    await handler.apply(
        db_session,
        _payload(str(region_id), tenant, section, user, ["tag-or"], ["tag-and"]),
        "upsert",
    )
    await db_session.flush()

    replica = (
        await db_session.execute(
            select(BpSalesRegionsReplicaModel).where(
                BpSalesRegionsReplicaModel.region_id == region_id
            )
        )
    ).scalar_one()

    assert replica.tenant_id == tenant.id
    assert replica.section_id == section.id
    assert replica.author_id == user.id
    assert replica.or_tags == ["tag-or"]
    assert replica.and_tags == ["tag-and"]

    await handler.apply(
        db_session,
        _payload(str(region_id), tenant, section, user, None, ["new-and"]),
        "upsert",
    )
    await db_session.flush()

    assert replica.or_tags is None
    assert replica.and_tags == ["new-and"]
    assert replica.replica_version == 2
