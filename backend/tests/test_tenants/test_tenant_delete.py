"""Регрессионные тесты удаления организации (ревью REL-9).

- Удаление тенанта без пользователей каскадно снимает инфраструктурные
  зависимости (permissions → roles → sections), платформенный раздел живёт.
- Наличие пользователей блокирует удаление (ValueError → 400 в роутере).
"""

import uuid

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.permissions.models import PermissionModel
from app.core.roles.models import RoleModel
from app.core.sections.models import SectionModel, SectionType
from app.core.tenants.models import TenantModel
from app.core.tenants.service import tenant_service
from app.core.users.models import UserModel

from tests.test_sales.conftest import (
    PASSWORD,
    _hash_password,
    _permission,
    _role,
    _section,
    _tenant,
)


def _make_user(
    tenant_id: uuid.UUID,
    email: str,
    *,
    is_superadmin: bool = False,
) -> UserModel:
    return UserModel(
        name=email,
        email=email,
        password=_hash_password(PASSWORD),
        tenant_id=tenant_id,
        is_admin=is_superadmin,
        is_superadmin=is_superadmin,
        role_ids=[],
    )


async def _count(db: AsyncSession, model: type, *conditions) -> int:
    result = await db.execute(
        select(func.count()).select_from(model).where(*conditions)
    )
    return result.scalar_one()


@pytest.mark.asyncio
async def test_delete_tenant_cascades_infrastructure(
    db_session: AsyncSession,
) -> None:
    tenant = await _tenant(db_session, "Tenant Delete Cascade")
    other = await _tenant(db_session, "Tenant Delete Operator")

    section = await _section(
        db_session, "Tenant Delete Общий", SectionType.TENANT_DEFAULT, tenant.id
    )
    platform = await _section(
        db_session, "Tenant Delete Платформа", SectionType.PLATFORM, None
    )
    role = await _role(db_session, "Tenant Delete Роль", tenant.id, [section.id])
    await _permission(db_session, role, doctype="sales_goods", full_access=True)

    operator = _make_user(
        other.id, "tenant_delete_op@test.org", is_superadmin=True
    )
    db_session.add(operator)
    await db_session.flush()

    deleted = await tenant_service.delete(
        db_session, tenant_id=tenant.id, current_session=operator
    )

    assert deleted is not None
    assert await _count(
        db_session, TenantModel, TenantModel.id == tenant.id
    ) == 0
    assert await _count(
        db_session, SectionModel, SectionModel.tenant_id == tenant.id
    ) == 0
    assert await _count(
        db_session, RoleModel, RoleModel.tenant_id == tenant.id
    ) == 0
    assert await _count(
        db_session, PermissionModel, PermissionModel.tenant_id == tenant.id
    ) == 0
    # Платформенный раздел (tenant_id NULL) не должен затрагиваться каскадом
    assert await _count(db_session, SectionModel, SectionModel.id == platform.id) == 1

    await db_session.rollback()


@pytest.mark.asyncio
async def test_delete_tenant_with_users_rejected(db_session: AsyncSession) -> None:
    tenant = await _tenant(db_session, "Tenant Delete Users")
    other = await _tenant(db_session, "Tenant Delete Operator2")

    user = _make_user(tenant.id, "tenant_delete_user@test.org")
    operator = _make_user(
        other.id, "tenant_delete_op2@test.org", is_superadmin=True
    )
    db_session.add_all([user, operator])
    await db_session.flush()

    with pytest.raises(ValueError, match="пользователи"):
        await tenant_service.delete(
            db_session, tenant_id=tenant.id, current_session=operator
        )

    await db_session.rollback()