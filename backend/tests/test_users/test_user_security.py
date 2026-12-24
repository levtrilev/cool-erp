"""Регрессионные тесты безопасности управления пользователями (ревью AUTH-1, AUTH-3, AUTH-4).

Покрытие:
- create_by_admin: не-суперадмин не может создать пользователя с is_superadmin=True;
  суперадмин может (легитимный сценарий не сломан).
- clear_user_sessions: смена пароля (trigger_logout) реально удаляет сессии
  пользователя из user_sessions; некритичное обновление сессии не трогает.
- Схемы: UserUpdateSchema отклоняет лишние поля (role_names и пр.),
  password под контролем min_length=8 в схемах регистрации и обновления.
"""

import uuid
from datetime import datetime, timedelta, timezone
from typing import cast

import pytest
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.access.schemas import UserProtocol
from app.core.auth.models import UserSession
from app.core.notes.models import NotesModel
from app.core.sections.models import SectionType
from app.core.users.crud import crud_user
from app.core.users.models import UserModel
from app.core.users.schemas import (
    UserRegisterSchema,
    UserResponseSchema,
    UserUpdateSchema,
)
from app.core.users.service import user_service

from tests.test_sales.conftest import (
    PASSWORD,
    _hash_password,
    _section,
    _tenant,
)


def _make_user(
    tenant_id: uuid.UUID,
    email: str,
    *,
    is_admin: bool = False,
    is_superadmin: bool = False,
) -> UserModel:
    return UserModel(
        name=email,
        email=email,
        password=_hash_password(PASSWORD),
        tenant_id=tenant_id,
        is_admin=is_admin,
        is_superadmin=is_superadmin,
        role_ids=[],
    )


async def _add_sessions(db: AsyncSession, user: UserModel, count: int) -> None:
    now = datetime.now(timezone.utc)
    for _ in range(count):
        db.add(
            UserSession(
                session_token=uuid.uuid4().hex,
                user_id=user.id,
                created_at=now,
                expires_at=now + timedelta(days=7),
                is_active="1",
            )
        )
    await db.flush()


async def _sessions_of(db: AsyncSession, user_id: uuid.UUID) -> list[UserSession]:
    result = await db.execute(
        select(UserSession).where(UserSession.user_id == user_id)
    )
    return list(result.scalars().all())


# ==================================================================
# AUTH-1: запрет эскалации привилегий при создании пользователя
# ==================================================================


@pytest.mark.asyncio
async def test_admin_cannot_create_superadmin(db_session: AsyncSession) -> None:
    tenant = await _tenant(db_session, "Users Security Tenant")
    admin = _make_user(tenant.id, "users_admin@test.org", is_admin=True)
    db_session.add(admin)
    await db_session.flush()

    user_in = UserRegisterSchema(
        name="Escalation",
        email="users_escalated@test.org",
        tenant_id=tenant.id,
        password=PASSWORD,
        is_superadmin=True,
    )

    with pytest.raises(PermissionError, match="суперадмин"):
        await user_service.create_by_admin(
            db_session,
            user_in=user_in,
            current_session=cast(UserProtocol, admin),
        )

    await db_session.rollback()


@pytest.mark.asyncio
async def test_superadmin_can_create_superadmin(db_session: AsyncSession) -> None:
    tenant = await _tenant(db_session, "Users Security Tenant")
    super_op = _make_user(
        tenant.id,
        "users_super_op@test.org",
        is_admin=True,
        is_superadmin=True,
    )
    db_session.add(super_op)
    await db_session.flush()

    user_in = UserRegisterSchema(
        name="Promoted",
        email="users_promoted@test.org",
        tenant_id=tenant.id,
        password=PASSWORD,
        is_superadmin=True,
    )

    new_user = await user_service.create_by_admin(
        db_session,
        user_in=user_in,
        current_session=cast(UserProtocol, super_op),
    )
    assert new_user.is_superadmin is True

    await db_session.rollback()


# ==================================================================
# AUTH-3: смена пароля реально сбрасывает живые сессии
# ==================================================================


@pytest.mark.asyncio
async def test_password_change_clears_sessions(db_session: AsyncSession) -> None:
    tenant = await _tenant(db_session, "Users Security Tenant")
    user = _make_user(tenant.id, "users_session_owner@test.org")
    db_session.add(user)
    await db_session.flush()
    await _add_sessions(db_session, user, count=2)
    assert len(await _sessions_of(db_session, user.id)) == 2

    old_hash = user.password
    changes = UserUpdateSchema(password="new-" + PASSWORD)
    updated = await user_service.update(
        db_session,
        user_id=user.id,
        user_changes=changes,
        current_session=cast(UserProtocol, user),
    )

    assert updated.password != old_hash
    assert await _sessions_of(db_session, user.id) == []

    await db_session.rollback()


@pytest.mark.asyncio
async def test_non_critical_update_keeps_sessions(db_session: AsyncSession) -> None:
    tenant = await _tenant(db_session, "Users Security Tenant")
    user = _make_user(tenant.id, "users_tags_owner@test.org")
    db_session.add(user)
    await db_session.flush()
    await _add_sessions(db_session, user, count=1)

    changes = UserUpdateSchema(tags=["red"])
    await user_service.update(
        db_session,
        user_id=user.id,
        user_changes=changes,
        current_session=cast(UserProtocol, user),
    )

    assert len(await _sessions_of(db_session, user.id)) == 1

    await db_session.rollback()


# ==================================================================
# AUTH-4: схемы — role_names запрещён, пароль под минимальной длиной
# ==================================================================


def test_update_schema_rejects_role_names() -> None:
    with pytest.raises(ValidationError):
        UserUpdateSchema.model_validate({"role_names": ["Хакер"]})


def test_update_schema_rejects_extra_fields() -> None:
    with pytest.raises(ValidationError):
        UserUpdateSchema.model_validate({"id": uuid.uuid4()})


def test_register_schema_password_min_length() -> None:
    base = {
        "name": "Short",
        "email": "users_short@test.org",
        "tenant_id": str(uuid.uuid4()),
    }

    with pytest.raises(ValidationError):
        UserRegisterSchema.model_validate({**base, "password": "1234567"})
    with pytest.raises(ValidationError):
        UserRegisterSchema.model_validate(base)

    schema = UserRegisterSchema.model_validate({**base, "password": "12345678"})
    assert schema.password == "12345678"


def test_update_schema_password_min_length() -> None:
    with pytest.raises(ValidationError):
        UserUpdateSchema.model_validate({"password": "1234567"})


def test_request_schemas_have_no_role_names() -> None:
    # role_names — производное поле: в схемах запроса его быть не должно
    # (AUTH-4 / чистка UserBaseSchema), в схеме ответа — нужно.
    assert "role_names" not in UserRegisterSchema.model_fields
    assert "role_names" not in UserUpdateSchema.model_fields
    assert "role_names" in UserResponseSchema.model_fields


# ==================================================================
# Удаление пользователя со связанными записями: 409, а не 500
# ==================================================================


def _make_note(
    db: AsyncSession,
    tenant_id: uuid.UUID,
    section_id: uuid.UUID,
    author_id: uuid.UUID,
    title: str = "Заметка",
) -> NotesModel:
    note = NotesModel(
        title=title,
        tenant_id=tenant_id,
        section_id=section_id,
        author_id=author_id,
    )
    db.add(note)
    return note


@pytest.mark.asyncio
async def test_delete_user_with_note_blocked(db_session: AsyncSession) -> None:
    # Заметка автора держит FK на users без ondelete — удаление должно
    # падать с IntegrityError (роутер переводит его в 409), а не в 500.
    tenant = await _tenant(db_session, "Users Delete Deps Tenant")
    section = await _section(
        db_session, "Users Delete Section", SectionType.TENANT_DEFAULT, tenant.id
    )
    operator = _make_user(
        tenant.id, "users_delete_admin@test.org", is_admin=True
    )
    victim = _make_user(tenant.id, "users_delete_deps@test.org")
    db_session.add_all([operator, victim])
    await db_session.flush()

    _make_note(db_session, tenant.id, section.id, victim.id)
    await db_session.flush()

    with pytest.raises(IntegrityError):
        await user_service.delete(
            db_session,
            user_id=victim.id,
            current_session=cast(UserProtocol, operator),
        )

    await db_session.rollback()


@pytest.mark.asyncio
async def test_find_blocking_references_lists_notes_only(
    db_session: AsyncSession,
) -> None:
    # Диагностика должна перечислять блокирующие FK: notes (author_id).
    # Сессии с ON DELETE CASCADE удаляются автоматически и в списке не значатся.
    tenant = await _tenant(db_session, "Users Refs Tenant")
    section = await _section(
        db_session, "Users Refs Section", SectionType.TENANT_DEFAULT, tenant.id
    )
    victim = _make_user(tenant.id, "users_refs_owner@test.org")
    db_session.add(victim)
    await db_session.flush()
    await _add_sessions(db_session, victim, count=1)

    _make_note(db_session, tenant.id, section.id, victim.id)
    await db_session.flush()

    refs = await crud_user.find_blocking_references(db_session, victim.id)
    assert refs == ["notes (author_id)"]

    await db_session.rollback()


@pytest.mark.asyncio
async def test_find_blocking_references_respects_limit(
    db_session: AsyncSession,
) -> None:
    # Два блокирующих FK на одного пользователя (author_id и created_by_user_id):
    # с limit список обрезается, без него — полный.
    tenant = await _tenant(db_session, "Users Refs Limit Tenant")
    section = await _section(
        db_session, "Users Refs Limit Section", SectionType.TENANT_DEFAULT, tenant.id
    )
    victim = _make_user(tenant.id, "users_refs_limit@test.org")
    db_session.add(victim)
    await db_session.flush()

    db_session.add_all(
        [
            NotesModel(
                title="Заметка 1",
                tenant_id=tenant.id,
                section_id=section.id,
                author_id=victim.id,
            ),
            NotesModel(
                title="Заметка 2",
                tenant_id=tenant.id,
                section_id=section.id,
                author_id=victim.id,
                created_by_user_id=victim.id,
            ),
        ]
    )
    await db_session.flush()

    full = await crud_user.find_blocking_references(db_session, victim.id)
    assert full == ["notes (author_id)", "notes (created_by_user_id)"]

    limited = await crud_user.find_blocking_references(
        db_session, victim.id, limit=1
    )
    assert limited == ["notes (author_id)"]

    await db_session.rollback()


@pytest.mark.asyncio
async def test_delete_user_after_note_removed(db_session: AsyncSession) -> None:
    # После удаления заметки пользователь удаляется штатно.
    tenant = await _tenant(db_session, "Users Delete Deps Tenant 2")
    section = await _section(
        db_session, "Users Delete Section 2", SectionType.TENANT_DEFAULT, tenant.id
    )
    operator = _make_user(
        tenant.id, "users_delete_admin2@test.org", is_admin=True
    )
    victim = _make_user(tenant.id, "users_delete_clean@test.org")
    db_session.add_all([operator, victim])
    await db_session.flush()

    note = _make_note(db_session, tenant.id, section.id, victim.id)
    await db_session.flush()

    await db_session.delete(note)
    await db_session.flush()

    deleted = await user_service.delete(
        db_session,
        user_id=victim.id,
        current_session=cast(UserProtocol, operator),
    )
    assert deleted is not None

    await db_session.rollback()