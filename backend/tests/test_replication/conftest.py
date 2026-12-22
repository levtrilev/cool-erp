"""Фикстуры тестов интерфейса администратора репликации (ТЗ replication_admin_ui_1.0)."""
import uuid
from datetime import datetime, timezone
from typing import Any, AsyncIterator

import bcrypt
import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.domains.models import DomainModel
from app.core.doctypes.models import DoctypeModel
from app.core.events.models import (
    CoreOutboxModel,
    CoreReplicationSubscriptionModel,
    CoreReplicationTaskModel,
)
from app.core.sections.models import SectionModel, SectionType
from app.core.tenants.models import TenantModel
from app.core.users.models import UserModel
from app.modules.inventory.goods_replica.models import InvSalesGoodsReplicaModel

PASSWORD = "password123"

# Тестовая пара «доменный тест» для репликатора (реальные обработчики не трогаем)
TEST_TARGET_DOMAIN = "test_domain"
TEST_AGGREGATE_TYPE = "test_type"
TEST_TARGET_TABLE = "inv_sales_goods_replica"


def _hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


class FakeReplicaHandler:
    """Обработчик-заглушка:only фиксирует вызовы apply (для тестов порядка)."""

    def __init__(self) -> None:
        self.applied: list[dict[str, Any]] = []

    def get_target_table(self) -> str:
        return TEST_TARGET_TABLE

    def get_target_domain(self) -> str:
        return TEST_TARGET_DOMAIN

    async def apply(
        self, db: AsyncSession, payload: dict[str, Any], operation: str
    ) -> None:
        self.applied.append({"payload": payload, "operation": operation})

    async def get_replicated_state(
        self, db: AsyncSession, tenant_id: uuid.UUID | None
    ) -> dict[uuid.UUID, datetime]:
        return {}


async def _tenant(db: AsyncSession, name: str) -> TenantModel:
    tenant = (
        await db.execute(select(TenantModel).where(TenantModel.name == name))
    ).scalar_one_or_none()
    if tenant is None:
        tenant = TenantModel(name=name, active=True)
        db.add(tenant)
        await db.flush()
    return tenant


async def _user(
    db: AsyncSession,
    email: str,
    tenant_id: uuid.UUID,
    *,
    is_admin: bool = False,
    is_superadmin: bool = False,
) -> UserModel:
    user = (
        await db.execute(select(UserModel).where(UserModel.email == email))
    ).scalar_one_or_none()
    if user is None:
        user = UserModel(
            name=email,
            email=email,
            password=_hash_password(PASSWORD),
            tenant_id=tenant_id,
            is_admin=is_admin,
            is_superadmin=is_superadmin,
            role_ids=[],
        )
        db.add(user)
        await db.flush()
    return user


@pytest_asyncio.fixture(autouse=True)
async def replication_registries(db_session: AsyncSession):
    """Явные активные домены/типы для выбора пар репликации.

    Общий fixture conftest создаёт домены с русскими названиями; репликация
    использует имена доменов как коды (`sales`, `inventory`, ...), поэтому
    для тестов этого каталога справочники приводятся к кодам.
    """
    domains = (
        ("sales", "Продажи"),
        ("inventory", "Склад"),
        ("business_partners", "Бизнес-партнёры"),
    )
    domain_ids: dict[str, uuid.UUID] = {}
    for name, description in domains:
        domain = (
            await db_session.execute(
                select(DomainModel).where(DomainModel.name == name)
            )
        ).scalar_one_or_none()
        if domain is None:
            domain = DomainModel(
                name=name,
                description=description,
                is_active=True,
            )
            db_session.add(domain)
            await db_session.flush()
        else:
            domain.is_active = True
        domain_ids[name] = domain.id

    doctypes = (
        ("sales_goods", "sales", "Товары"),
        ("inv_warehouses", "inventory", "Склады"),
        ("sales_regions", "sales", "Регионы"),
    )
    for doctype, domain_name, doctype_name in doctypes:
        item = (
            await db_session.execute(
                select(DoctypeModel).where(DoctypeModel.doctype == doctype)
            )
        ).scalar_one_or_none()
        if item is None:
            db_session.add(
                DoctypeModel(
                    domain_id=domain_ids[domain_name],
                    doctype=doctype,
                    doctype_name=doctype_name,
                    is_active=True,
                )
            )
        else:
            item.domain_id = domain_ids[domain_name]
            item.doctype_name = doctype_name
            item.is_active = True
    await db_session.commit()


async def make_task(
    db: AsyncSession,
    *,
    tenant_id: uuid.UUID | None = None,
    aggregate_type: str = "sales_goods",
    target_domain: str = "inventory",
    target_table: str = "inv_sales_goods_replica",
    status: str = "pending",
    sequence_no: int = 1,
    ordering_key: str | None = None,
    operation: str = "upsert",
    payload: dict[str, Any] | None = None,
    created_at: datetime | None = None,
    attempts: int = 0,
    last_error: str | None = None,
) -> CoreReplicationTaskModel:
    """Создать событие outbox + задачу репликации (задача требует event_id FK)."""
    aggregate_id = uuid.uuid4()
    base_payload: dict[str, Any] = {
        "id": str(aggregate_id),
        "tenant_id": str(tenant_id) if tenant_id is not None else None,
        "is_deleted": False,
    }
    event = CoreOutboxModel(
        event_type=f"{aggregate_type}.changed",
        source_domain="sales",
        aggregate_type=aggregate_type,
        aggregate_id=aggregate_id,
        payload=payload if payload is not None else base_payload,
        ordering_key=ordering_key or f"sales:{aggregate_type}:{aggregate_id}",
    )
    db.add(event)
    await db.flush()
    task = CoreReplicationTaskModel(
        event_id=event.id,
        target_domain=target_domain,
        target_table=target_table,
        aggregate_type=aggregate_type,
        operation=operation,
        payload=payload if payload is not None else base_payload,
        ordering_key=ordering_key or f"sales:{aggregate_type}:{aggregate_id}",
        sequence_no=sequence_no,
        status=status,
        attempts=attempts,
        last_error=last_error,
        created_at=created_at or datetime.now(timezone.utc),
        tenant_id=tenant_id,
    )
    db.add(task)
    await db.flush()
    return task


async def make_subscription(
    db: AsyncSession,
    *,
    source_domain: str = "sales",
    aggregate_type: str = "sales_goods",
    target_domain: str = "inventory",
    target_table: str = "inv_sales_goods_replica",
    is_active: bool = True,
) -> CoreReplicationSubscriptionModel:
    """Создать подписку напрямую в БД (для сценариев, где API не нужен)."""
    sub = CoreReplicationSubscriptionModel(
        source_domain=source_domain,
        aggregate_type=aggregate_type,
        target_domain=target_domain,
        target_table=target_table,
        is_active=is_active,
    )
    db.add(sub)
    await db.flush()
    return sub


async def make_replica_row(
    db: AsyncSession,
    *,
    goods_id: uuid.UUID,
    tenant_id: uuid.UUID,
    section_id: uuid.UUID,
    author_id: uuid.UUID,
    name: str = "Реплика",
) -> InvSalesGoodsReplicaModel:
    """Строка реплики товаров в домене-получателе (inventory)."""
    row = InvSalesGoodsReplicaModel(
        goods_id=goods_id,
        name=name,
        tenant_id=tenant_id,
        section_id=section_id,
        author_id=author_id,
    )
    db.add(row)
    await db.flush()
    return row


@pytest_asyncio.fixture
async def repl_env(db_session: AsyncSession) -> dict[str, Any]:
    """Тенанты A/B, пользователи (рядовой, админы A/B, суперадмин), раздел A."""
    db = db_session
    tenant_a = await _tenant(db, "Repl Тенант A")
    tenant_b = await _tenant(db, "Repl Тенант B")

    section_a_stmt = select(SectionModel).where(
        SectionModel.name == "Repl Раздел A",
        SectionModel.tenant_id == tenant_a.id,
    )
    section_a = (await db.execute(section_a_stmt)).scalars().first()
    if section_a is None:
        section_a = SectionModel(
            name="Repl Раздел A",
            section_type=SectionType.TENANT_DEFAULT,
            tenant_id=tenant_a.id,
        )
        db.add(section_a)
        await db.flush()

    user_reg = await _user(db, "repl_user@test.org", tenant_a.id)
    admin_a = await _user(db, "repl_admin_a@test.org", tenant_a.id, is_admin=True)
    admin_b = await _user(db, "repl_admin_b@test.org", tenant_b.id, is_admin=True)
    superuser = await _user(
        db, "repl_super@test.org", tenant_a.id, is_superadmin=True
    )
    await db.commit()

    return {
        "tenant_a": tenant_a,
        "tenant_b": tenant_b,
        "section_a": section_a,
        "user_reg": user_reg,
        "admin_a": admin_a,
        "admin_b": admin_b,
        "superuser": superuser,
        "password": PASSWORD,
    }


@pytest_asyncio.fixture
async def repl_cookies(
    client: AsyncClient,
    login_and_get_cookie,
    repl_env: dict[str, Any],
) -> dict[str, dict[str, str]]:
    """Куки сессий для каждого роли-пользователя."""
    pwd = repl_env["password"]
    return {
        "reg": await login_and_get_cookie("repl_user@test.org", pwd),
        "admin_a": await login_and_get_cookie("repl_admin_a@test.org", pwd),
        "admin_b": await login_and_get_cookie("repl_admin_b@test.org", pwd),
        "super": await login_and_get_cookie("repl_super@test.org", pwd),
    }


@pytest.fixture
def set_role(client: AsyncClient, repl_cookies: dict[str, dict[str, str]]):
    """Переключение роли: куки ставятся на клиент (конвенция проекта —
    client.cookies.update; per-request cookies перебиваются jar'ом)."""

    def _set(role: str) -> None:
        client.cookies.clear()
        client.cookies.update(repl_cookies[role])

    return _set
