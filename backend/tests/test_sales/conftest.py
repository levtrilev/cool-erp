"""Фикстуры characterization-тестов модуля sales.goods (doctype sales_goods)."""

import uuid

import bcrypt
import pytest_asyncio
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.doctypes.models import DoctypeModel
from app.core.permissions.models import PermissionModel
from app.core.roles.models import RoleModel
from app.core.sections.models import SectionModel, SectionType
from app.core.tenants.models import TenantModel
from app.core.users.models import UserModel
from app.modules.sales.goods.models import SalesGoodsModel

GOODS_DOCTYPE = "sales_goods"
PASSWORD = "password123"


def _hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


async def _tenant(db: AsyncSession, name: str) -> TenantModel:
    tenant = (
        await db.execute(select(TenantModel).where(TenantModel.name == name))
    ).scalar_one_or_none()
    if tenant is None:
        tenant = TenantModel(name=name, active=True)
        db.add(tenant)
        await db.flush()
    return tenant


async def _section(
    db: AsyncSession,
    name: str,
    section_type: SectionType,
    tenant_id: uuid.UUID | None,
) -> SectionModel:
    # Платформенный раздел должен быть ОДИН на БД (иначе ломается
    # scalar_one_or_none в корневом conftest.setup_test_data) — переиспользуем.
    stmt = select(SectionModel).where(
        SectionModel.section_type == section_type,
        SectionModel.tenant_id.is_(None) if tenant_id is None
        else SectionModel.tenant_id == tenant_id,
    )
    if section_type != SectionType.PLATFORM:
        stmt = stmt.where(SectionModel.name == name)
    section = (await db.execute(stmt)).scalars().first()
    if section is None:
        section = SectionModel(
            name=name, section_type=section_type, tenant_id=tenant_id
        )
        db.add(section)
        await db.flush()
    return section


async def _role(
    db: AsyncSession,
    name: str,
    tenant_id: uuid.UUID,
    section_ids: list[uuid.UUID],
) -> RoleModel:
    role = (
        await db.execute(
            select(RoleModel).where(
                RoleModel.name == name, RoleModel.tenant_id == tenant_id
            )
        )
    ).scalar_one_or_none()
    if role is None:
        role = RoleModel(
            name=name,
            tenant_id=tenant_id,
            section_ids=section_ids,
            section_names=[str(sid) for sid in section_ids],
        )
        db.add(role)
        await db.flush()
    return role


async def _permission(
    db: AsyncSession,
    role: RoleModel,
    *,
    doctype: str = GOODS_DOCTYPE,
    full_access: bool = False,
    author: bool = False,
    reader: bool = False,
    editor: bool = False,
    can_delete: bool = False,
) -> PermissionModel:
    await db.execute(delete(PermissionModel).where(PermissionModel.role_id == role.id))
    permission = PermissionModel(
        role_id=role.id,
        tenant_id=role.tenant_id,
        doctype=doctype,
        doctype_name=doctype,
        full_access=full_access,
        author=author,
        reader=reader,
        editor=editor,
        can_delete=can_delete,
    )
    db.add(permission)
    await db.flush()
    return permission


async def _user(
    db: AsyncSession,
    email: str,
    tenant_id: uuid.UUID,
    role_ids: list[uuid.UUID],
    *,
    is_superadmin: bool = False,
    tags: list[str] | None = None,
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
            is_admin=False,
            is_superadmin=is_superadmin,
            role_ids=role_ids,
            tags=tags,
        )
        db.add(user)
        await db.flush()
    return user


async def create_goods(
    db: AsyncSession,
    *,
    tenant_id: uuid.UUID,
    section_id: uuid.UUID,
    author_id: uuid.UUID,
    name: str = "Тестовый товар",
    or_tags: list[str] | None = None,
    and_tags: list[str] | None = None,
) -> SalesGoodsModel:
    """Создаёт товар напрямую в БД (независимо от CRUD/API)."""
    goods = SalesGoodsModel(
        name=name,
        tenant_id=tenant_id,
        section_id=section_id,
        author_id=author_id,
        version=1,
        doc_status="draft",
        or_tags=or_tags,
        and_tags=and_tags,
    )
    db.add(goods)
    await db.flush()
    await db.refresh(goods)
    return goods


@pytest_asyncio.fixture
async def goods_env(db_session: AsyncSession) -> dict[str, object]:
    """
    Полная структура для тестов goods: тенанты, разделы, роли, permissions,
    пользователи. Идемпотентна (создаёт только отсутствующие записи).
    """
    db = db_session

    tenant_a = await _tenant(db, "Goods Тенант A")
    tenant_b = await _tenant(db, "Goods Тенант B")

    section_a = await _section(
        db, "Goods Общий-Тенант A", SectionType.TENANT_DEFAULT, tenant_a.id
    )
    section_b = await _section(
        db, "Goods Общий-Тенант B", SectionType.TENANT_DEFAULT, tenant_b.id
    )
    section_platform = await _section(
        db, "Goods Общий", SectionType.PLATFORM, None
    )
    section_x = await _section(
        db, "Goods Раздел X", SectionType.CUSTOM, tenant_a.id
    )

    # --- Роли и permissions (doctype sales_goods) -------------------------
    role_admin_a = await _role(
        db, "Goods Админ A", tenant_a.id, [section_a.id, section_platform.id]
    )
    await _permission(
        db, role_admin_a, full_access=True, author=True, reader=True,
        editor=True, can_delete=True,
    )

    role_editor_a = await _role(
        db, "Goods Редактор A", tenant_a.id, [section_a.id]
    )
    await _permission(db, role_editor_a, editor=True, reader=True)

    role_reader_a = await _role(
        db, "Goods Читатель A", tenant_a.id, [section_a.id]
    )
    await _permission(db, role_reader_a, reader=True)

    role_author_a = await _role(
        db, "Goods Автор A", tenant_a.id, [section_a.id]
    )
    # Только author: не-автор чужих документов не получает даже reader
    await _permission(db, role_author_a, author=True)

    role_nosec_a = await _role(
        db, "Goods Без разделов A", tenant_a.id, []
    )
    await _permission(db, role_nosec_a, full_access=True)

    role_tagged_reader_a = await _role(
        db, "Goods Читатель с тегами A", tenant_a.id, [section_a.id]
    )
    await _permission(db, role_tagged_reader_a, reader=True)

    role_other_doctype_a = await _role(
        db, "Goods Чужой домен A", tenant_a.id, [section_a.id]
    )
    await _permission(
        db, role_other_doctype_a, doctype="bp_companies",
        full_access=True, reader=True,
    )

    # Роль тенанта B видит платформенный раздел и раздел A тенанта A
    # (section_ids — просто UUID; permission принадлежит тенанту роли).
    role_b = await _role(
        db, "Goods Роль B", tenant_b.id, [section_platform.id, section_a.id]
    )
    await _permission(db, role_b, full_access=True, reader=True)

    # --- Пользователи ------------------------------------------------------
    admin_a = await _user(db, "goods_admin_a@test.org", tenant_a.id, [role_admin_a.id])
    editor_a = await _user(db, "goods_editor_a@test.org", tenant_a.id, [role_editor_a.id])
    reader_a = await _user(db, "goods_reader_a@test.org", tenant_a.id, [role_reader_a.id])
    author_a = await _user(db, "goods_author_a@test.org", tenant_a.id, [role_author_a.id])
    nosec_a = await _user(db, "goods_nosec_a@test.org", tenant_a.id, [role_nosec_a.id])
    tagged_reader_a = await _user(
        db, "goods_tagged_reader_a@test.org", tenant_a.id,
        [role_tagged_reader_a.id], tags=["red"],
    )
    noperm_a = await _user(db, "goods_noperm_a@test.org", tenant_a.id, [role_other_doctype_a.id])

    user_b = await _user(db, "goods_user_b@test.org", tenant_b.id, [role_b.id])
    super_b = await _user(
        db, "goods_super_b@test.org", tenant_b.id, [role_b.id], is_superadmin=True
    )

    await db.commit()

    return {
        "tenant_a": tenant_a,
        "tenant_b": tenant_b,
        "section_a": section_a,
        "section_b": section_b,
        "section_platform": section_platform,
        "section_x": section_x,
        "admin_a": admin_a,
        "editor_a": editor_a,
        "reader_a": reader_a,
        "author_a": author_a,
        "nosec_a": nosec_a,
        "tagged_reader_a": tagged_reader_a,
        "noperm_a": noperm_a,
        "user_b": user_b,
        "super_b": super_b,
        "password": PASSWORD,
    }


@pytest_asyncio.fixture
async def set_doctype_tag_flags(db_session: AsyncSession):
    """Устанавливает переключатели тегов doctype sales_goods; сбрасывает после теста."""

    async def _set(or_enforced: bool, and_enforced: bool) -> None:
        doctype_model = (
            await db_session.execute(
                select(DoctypeModel).where(DoctypeModel.doctype == GOODS_DOCTYPE)
            )
        ).scalar_one()
        doctype_model.apply_or_tags = or_enforced
        doctype_model.apply_and_tags = and_enforced
        await db_session.commit()

    yield _set
    await _set(False, False)