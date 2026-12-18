"""Characterization-тесты CRUD-жизненного цикла companies (Правило №40).

Контрольный модуль тиражирования CRUD-тестов goods.
ФИКСИРУЕТ ОТЛИЧИЕ ОТ goods: crud_company.save_with_version при уровне < 2
поднимает CompanyNotFoundError (а не PermissionError, как в goods) —
ТЗ §2.3: «запись не существует для пользователя».
"""

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.doctypes.document_base import EDITING_LOCK_TIMEOUT_MINUTES
from app.modules.business_partners.companies.crud import crud_company
from app.modules.business_partners.companies.exceptions import (
    CompanyEditingLockedError,
    CompanyNotFoundError,
    CompanyPermissionError,
    CompanyVersionConflictError,
)
from app.modules.business_partners.companies.models import BpCompanyModel
from app.modules.business_partners.companies.schemas import BpCompanyUpdateSchema

from tests.test_business_partners.conftest import create_company


async def _lock(
    db: AsyncSession,
    company: BpCompanyModel,
    *,
    user_id: uuid.UUID,
    minutes_ago: int = 0,
) -> None:
    """Ставит блокировку вручную (для сценариев «чужая» и «просроченная»)."""
    company.editing_by_user_id = user_id
    company.editing_since = datetime.now(timezone.utc) - timedelta(minutes=minutes_ago)
    await db.commit()


# ======================================================================
# get_for_user: видимость
# ======================================================================
@pytest.mark.asyncio
class TestGetForUser:
    async def test_invisible_document_returns_none(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_x"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()

        result = await crud_company.get_for_user(
            db_session,
            company_id=doc.id,
            user=t["admin_a"],  # type: ignore[arg-type]
            tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
        )
        assert result is None

    async def test_other_tenant_returns_none(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()

        result = await crud_company.get_for_user(
            db_session,
            company_id=doc.id,
            user=t["user_b"],  # type: ignore[arg-type]
            tenant_id=t["tenant_b"].id,  # type: ignore[union-attr]
        )
        assert result is None

    async def test_visible_document_returned(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()

        result = await crud_company.get_for_user(
            db_session,
            company_id=doc.id,
            user=t["reader_a"],  # type: ignore[arg-type]
            tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
        )
        assert result is not None
        assert result.id == doc.id


# ======================================================================
# acquire_editing_lock / release_editing_lock
# ======================================================================
@pytest.mark.asyncio
class TestEditingLock:
    async def test_reader_cannot_acquire_lock(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        """Захват блокировки только с уровня >= 2."""
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()

        with pytest.raises(CompanyPermissionError):
            await crud_company.acquire_editing_lock(
                db_session,
                company_id=doc.id,
                user=t["reader_a"],  # type: ignore[arg-type]
                tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
                user_id=t["reader_a"].id,  # type: ignore[union-attr]
            )

    async def test_admin_acquires_lock(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()

        locked = await crud_company.acquire_editing_lock(
            db_session,
            company_id=doc.id,
            user=t["admin_a"],  # type: ignore[arg-type]
            tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
            user_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        assert locked.editing_by_user_id == t["admin_a"].id
        assert locked.is_editing_locked is True

    async def test_second_user_cannot_acquire_fresh_lock(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()
        await _lock(db_session, doc, user_id=t["admin_a"].id)  # type: ignore[union-attr]

        with pytest.raises(CompanyEditingLockedError):
            await crud_company.acquire_editing_lock(
                db_session,
                company_id=doc.id,
                user=t["editor_a"],  # type: ignore[arg-type]
                tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
                user_id=t["editor_a"].id,  # type: ignore[union-attr]
            )

    async def test_expired_lock_can_be_reacquired(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        """Просроченная блокировка (> EDITING_LOCK_TIMEOUT_MINUTES) перехватывается."""
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()
        await _lock(
            db_session,
            doc,
            user_id=t["admin_a"].id,  # type: ignore[union-attr]
            minutes_ago=EDITING_LOCK_TIMEOUT_MINUTES + 1,
        )

        locked = await crud_company.acquire_editing_lock(
            db_session,
            company_id=doc.id,
            user=t["editor_a"],  # type: ignore[arg-type]
            tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
            user_id=t["editor_a"].id,  # type: ignore[union-attr]
        )
        assert locked.editing_by_user_id == t["editor_a"].id

    async def test_owner_releases_lock(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()
        await _lock(db_session, doc, user_id=t["admin_a"].id)  # type: ignore[union-attr]

        released = await crud_company.release_editing_lock(
            db_session,
            company_id=doc.id,
            user=t["admin_a"],  # type: ignore[arg-type]
            tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
            user_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        assert released.editing_by_user_id is None
        assert released.editing_since is None

    async def test_non_owner_cannot_release_lock(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()
        await _lock(db_session, doc, user_id=t["admin_a"].id)  # type: ignore[union-attr]

        with pytest.raises(CompanyEditingLockedError):
            await crud_company.release_editing_lock(
                db_session,
                company_id=doc.id,
                user=t["editor_a"],  # type: ignore[arg-type]
                tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
                user_id=t["editor_a"].id,  # type: ignore[union-attr]
            )


# ======================================================================
# save_with_version: оптимистическая блокировка + блокировка редактирования
# ======================================================================
@pytest.mark.asyncio
class TestSaveWithVersion:
    async def test_reader_save_raises_not_found(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        """
        ОТЛИЧИЕ ОТ goods: crud_company.save_with_version при уровне < 2
        поднимает CompanyNotFoundError (ТЗ §2.3 «запись не существует»),
        тогда как goods raises GoodsPermissionError.
        """
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()

        with pytest.raises(CompanyNotFoundError):
            await crud_company.save_with_version(
                db_session,
                company_id=doc.id,
                obj_in=BpCompanyUpdateSchema(name="Новое имя", version=1),
                user=t["reader_a"],  # type: ignore[arg-type]
                tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
                user_id=t["reader_a"].id,  # type: ignore[union-attr]
            )

    async def test_version_conflict(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()

        with pytest.raises(CompanyVersionConflictError):
            await crud_company.save_with_version(
                db_session,
                company_id=doc.id,
                obj_in=BpCompanyUpdateSchema(name="Новое имя", version=999),
                user=t["editor_a"],  # type: ignore[arg-type]
                tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
                user_id=t["editor_a"].id,  # type: ignore[union-attr]
            )

    async def test_successful_update_bumps_version_and_clears_lock(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()
        # Владелец блокировки сам же сохраняет — блокировка снимается
        await _lock(db_session, doc, user_id=t["admin_a"].id)  # type: ignore[union-attr]

        updated = await crud_company.save_with_version(
            db_session,
            company_id=doc.id,
            obj_in=BpCompanyUpdateSchema(name="Новое имя", version=1),
            user=t["admin_a"],  # type: ignore[arg-type]
            tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
            user_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        assert updated.name == "Новое имя"
        assert updated.version == 2
        assert updated.editing_by_user_id is None
        assert updated.editing_since is None

    async def test_save_while_locked_by_other_raises(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()
        await _lock(db_session, doc, user_id=t["admin_a"].id)  # type: ignore[union-attr]

        with pytest.raises(CompanyEditingLockedError):
            await crud_company.save_with_version(
                db_session,
                company_id=doc.id,
                obj_in=BpCompanyUpdateSchema(name="Новое имя", version=1),
                user=t["editor_a"],  # type: ignore[arg-type]
                tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
                user_id=t["editor_a"].id,  # type: ignore[union-attr]
            )


# ======================================================================
# mark_deleted: мягкое удаление
# ======================================================================
@pytest.mark.asyncio
class TestMarkDeleted:
    async def test_reader_cannot_delete(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        """Уровень 1, can_delete=False → CompanyNotFoundError (deny-by-default)."""
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()

        with pytest.raises(CompanyNotFoundError):
            await crud_company.mark_deleted(
                db_session,
                company_id=doc.id,
                user=t["reader_a"],  # type: ignore[arg-type]
                tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
                user_id=t["reader_a"].id,  # type: ignore[union-attr]
            )

    async def test_editor_deletes_soft(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        """Уровень >= 2 → автоматическое can_delete; deleted_at + version+1."""
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()

        deleted = await crud_company.mark_deleted(
            db_session,
            company_id=doc.id,
            user=t["editor_a"],  # type: ignore[arg-type]
            tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
            user_id=t["editor_a"].id,  # type: ignore[union-attr]
        )
        assert deleted.deleted_at is not None
        assert deleted.deleted_by_user_id == t["editor_a"].id
        assert deleted.version == 2
        assert deleted.is_editing_locked is False

    async def test_deleted_document_invisible_in_get_multi(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()
        await crud_company.mark_deleted(
            db_session,
            company_id=doc.id,
            user=t["editor_a"],  # type: ignore[arg-type]
            tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
            user_id=t["editor_a"].id,  # type: ignore[union-attr]
        )

        items, _ = await crud_company.get_multi(
            db_session,
            user=t["admin_a"],  # type: ignore[arg-type]
            tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
        )
        # Инвариант: удалённая запись не возвращается списке
        assert all(item.id != doc.id for item in items)

    async def test_delete_while_locked_by_other_raises(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()
        await _lock(db_session, doc, user_id=t["admin_a"].id)  # type: ignore[union-attr]

        with pytest.raises(CompanyEditingLockedError):
            await crud_company.mark_deleted(
                db_session,
                company_id=doc.id,
                user=t["editor_a"],  # type: ignore[arg-type]
                tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
                user_id=t["editor_a"].id,  # type: ignore[union-attr]
            )