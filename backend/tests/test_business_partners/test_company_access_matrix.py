"""Characterization-тесты матрицы решений AccessService (ТЗ §8.2/§8.3) для companies.

Контрольный модуль тиражирования матрицы goods (tests/test_sales).
Матрица строится по ТЗ, а не по коду: каждый кейс — строка таблицы решений.
"""

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.access.schemas import (
    AccessResult,
    AccessSource,
    DocumentAccessView,
)
from app.core.access.service import AccessService
from app.core.users.models import UserModel
from app.modules.business_partners.companies.crud import crud_company
from app.modules.business_partners.companies.models import BpCompanyModel

from tests.test_business_partners.conftest import create_company


async def resolve(
    db: AsyncSession, user: UserModel, doc: BpCompanyModel
) -> AccessResult:
    view = DocumentAccessView(
        id=doc.id,
        tenant_id=doc.tenant_id,
        section_id=doc.section_id,
        author_id=doc.author_id,
        or_tags=doc.or_tags,
        and_tags=doc.and_tags,
        doctype=doc.__tablename__,
    )
    service = AccessService(db)
    return await service.resolve_access(user, view)


# ======================================================================
# СЛОЙ 1: ТЕНАНТ (§3.1) + исключение platform (Вариант D)
# ======================================================================
@pytest.mark.asyncio
class TestTenantLayer:
    async def test_other_tenant_denied(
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

        result = await resolve(db_session, t["user_b"], doc)  # type: ignore[arg-type]
        assert result.visible is False
        assert result.level == 0
        assert result.can_delete is False
        assert result.source == AccessSource.NONE.value

    async def test_superadmin_cross_tenant_visible(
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

        result = await resolve(db_session, t["super_b"], doc)  # type: ignore[arg-type]
        assert result.visible is True
        assert result.level == 4
        assert result.can_delete is True
        assert result.source == AccessSource.ROLE.value


# ======================================================================
# СЛОЙ 2-3: РАЗДЕЛЫ / PERMISSION (§3.2, §3.4)
# ======================================================================
@pytest.mark.asyncio
class TestSectionAndPermissionLayers:
    async def test_custom_section_not_in_role_denied(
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

        result = await resolve(db_session, t["admin_a"], doc)  # type: ignore[arg-type]
        assert result.visible is False

    async def test_role_without_sections_denied(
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

        result = await resolve(db_session, t["nosec_a"], doc)  # type: ignore[arg-type]
        assert result.visible is False

    async def test_no_permission_for_doctype_denied(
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

        result = await resolve(db_session, t["noperm_a"], doc)  # type: ignore[arg-type]
        assert result.visible is False


# ======================================================================
# СЛОЙ 4: УРОВЕНЬ ДОСТУПА (§5.1)
# ======================================================================
@pytest.mark.asyncio
class TestAccessLevels:
    async def test_reader_level_1_no_delete(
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

        result = await resolve(db_session, t["reader_a"], doc)  # type: ignore[arg-type]
        assert result.visible is True
        assert result.level == 1
        assert result.can_delete is False

    async def test_editor_level_2_auto_delete(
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

        result = await resolve(db_session, t["editor_a"], doc)  # type: ignore[arg-type]
        assert result.visible is True
        assert result.level == 2
        # can_delete=True автоматически при уровне >= 2 (§5.2)
        assert result.can_delete is True

    async def test_author_own_document_level_3(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["author_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()

        result = await resolve(db_session, t["author_a"], doc)  # type: ignore[arg-type]
        assert result.visible is True
        assert result.level == 3
        assert result.can_delete is True

    async def test_author_permission_not_author_denied(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        """Роль только с author-флагом: чужой документ → уровень 0 → отказ."""
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()

        result = await resolve(db_session, t["author_a"], doc)  # type: ignore[arg-type]
        assert result.visible is False

    async def test_full_access_level_4(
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

        result = await resolve(db_session, t["admin_a"], doc)  # type: ignore[arg-type]
        assert result.visible is True
        assert result.level == 4
        assert result.can_delete is True


# ======================================================================
# ПЛАТФОРМЕННЫЙ РАЗДЕЛ: потолок чтения (§4.3.3, Вариант D)
# ======================================================================
@pytest.mark.asyncio
class TestPlatformCap:
    async def test_platform_full_access_capped_to_reader(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_platform"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()

        result = await resolve(db_session, t["user_b"], doc)  # type: ignore[arg-type]
        assert result.visible is True
        assert result.level == 1  # full_access → потолок READER
        assert result.can_delete is False

    async def test_platform_author_role_not_covering_platform_denied(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        """Роль авторa не содержит платформенный раздел → отказ на слое разделов."""
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_platform"].id,
            author_id=t["author_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()

        result = await resolve(db_session, t["author_a"], doc)  # type: ignore[arg-type]
        assert result.visible is False

    async def test_platform_editor_role_not_covering_platform_denied(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        t = company_env
        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_platform"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()

        result = await resolve(db_session, t["editor_a"], doc)  # type: ignore[arg-type]
        assert result.visible is False


# ======================================================================
# ТЕГИ (§6.6, §6.7, §7): переключатели apply_or_tags / apply_and_tags
# ======================================================================
@pytest.mark.asyncio
class TestTagMatrix:
    async def test_untagged_document_requires_full_level(
        self,
        db_session: AsyncSession,
        company_env: dict,
        set_company_tag_flags,  # type: ignore[no-untyped-def]
    ) -> None:
        """§6.6: безтеговый документ при включённом or — только уровень FULL."""
        t = company_env
        await set_company_tag_flags(True, False)

        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
            or_tags=None,
        )
        await db_session.commit()

        editor_result = await resolve(db_session, t["editor_a"], doc)  # type: ignore[arg-type]
        assert editor_result.visible is False

        admin_result = await resolve(db_session, t["admin_a"], doc)  # type: ignore[arg-type]
        assert admin_result.visible is True

    @pytest.mark.parametrize("empty_value", [None, []], ids=["null", "empty_array"])
    async def test_null_and_empty_tags_equivalent(
        self,
        db_session: AsyncSession,
        company_env: dict,
        set_company_tag_flags,  # type: ignore[no-untyped-def]
        empty_value: list[str] | None,
    ) -> None:
        """NULL и [] трактуются одинаково: тегов нет (§6.6)."""
        t = company_env
        await set_company_tag_flags(True, False)

        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
            or_tags=empty_value,
        )
        await db_session.commit()

        result = await resolve(db_session, t["editor_a"], doc)  # type: ignore[arg-type]
        assert result.visible is False  # безтеговый, уровень < FULL

    async def test_or_tags_intersection(
        self,
        db_session: AsyncSession,
        company_env: dict,
        set_company_tag_flags,  # type: ignore[no-untyped-def]
    ) -> None:
        """§6.7 or: документ виден, если or_tags ∩ user_tags ≠ ∅."""
        t = company_env
        await set_company_tag_flags(True, False)

        tagged_doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
            or_tags=["red"],
        )
        other_doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
            or_tags=["blue"],
        )
        await db_session.commit()

        user = t["tagged_reader_a"]  # type: ignore[union-attr]
        visible = await resolve(db_session, user, tagged_doc)  # type: ignore[arg-type]
        assert visible.visible is True

        hidden = await resolve(db_session, user, other_doc)  # type: ignore[arg-type]
        assert hidden.visible is False

    async def test_and_tags_subset(
        self,
        db_session: AsyncSession,
        company_env: dict,
        set_company_tag_flags,  # type: ignore[no-untyped-def]
    ) -> None:
        """§6.7 and: документ виден, если and_tags ⊆ user_tags."""
        t = company_env
        await set_company_tag_flags(False, True)

        full_doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
            and_tags=["red"],
        )
        extra_doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
            and_tags=["red", "blue"],
        )
        await db_session.commit()

        user = t["tagged_reader_a"]  # type: ignore[union-attr]  # tags=["red"]
        visible = await resolve(db_session, user, full_doc)  # type: ignore[arg-type]
        assert visible.visible is True

        hidden = await resolve(db_session, user, extra_doc)  # type: ignore[arg-type]
        assert hidden.visible is False

    async def test_both_enforced_or_only_is_untagged(
        self,
        db_session: AsyncSession,
        company_env: dict,
        set_company_tag_flags,  # type: ignore[no-untyped-def]
    ) -> None:
        """Оба переключателя включены, у документа только or_tags → «без тегов» по §6.6."""
        t = company_env
        await set_company_tag_flags(True, True)

        doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
            or_tags=["red"],
            and_tags=None,
        )
        await db_session.commit()

        # tagged_reader (level 1) не проходит: and_tags пусты → untagged → нужен FULL
        result = await resolve(db_session, t["tagged_reader_a"], doc)  # type: ignore[arg-type]
        assert result.visible is False

        admin_result = await resolve(db_session, t["admin_a"], doc)  # type: ignore[arg-type]
        assert admin_result.visible is True

    async def test_user_without_tags_sees_only_untagged(
        self,
        db_session: AsyncSession,
        company_env: dict,
        set_company_tag_flags,  # type: ignore[no-untyped-def]
    ) -> None:
        """Пользователь без тегов проходит только по «пустым» документам (§6.7)."""
        t = company_env
        await set_company_tag_flags(True, False)

        tagged_doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
            or_tags=["red"],
        )
        await db_session.commit()

        result = await resolve(db_session, t["reader_a"], tagged_doc)  # type: ignore[arg-type]
        assert result.visible is False


# ======================================================================
# SQL-СЛОЙ: build_access_filter через crud_company.get_multi
# ======================================================================
@pytest.mark.asyncio
class TestBuildAccessFilter:
    async def test_no_candidates_returns_empty(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        """Нет кандидатов (роль без разделов) → фильтр None → пустой список."""
        t = company_env
        await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        await db_session.commit()

        items, total = await crud_company.get_multi(
            db_session,
            user=t["nosec_a"],  # type: ignore[arg-type]
            tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
        )
        assert items == []
        assert total == 0

    async def test_author_sees_only_own_documents(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        """Уровень «Автор» даёт видимость только своих документов."""
        t = company_env
        own = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["author_a"].id,  # type: ignore[union-attr]
            name="Своя компания",
        )
        foreign = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
            name="Чужая компания",
        )
        await db_session.commit()

        items, _ = await crud_company.get_multi(
            db_session,
            user=t["author_a"],  # type: ignore[arg-type]
            tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
        )
        ids = {str(item.id) for item in items}
        assert str(own.id) in ids
        assert str(foreign.id) not in ids
        # Инвариант: автору видны ТОЛЬКО его документы (в БД могут остаться
        # документы других тестов той же сессии — они не нарушают инвариант)
        assert all(item.author_id == t["author_a"].id for item in items)

    async def test_tenant_condition_with_platform_exception(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        """user_b (тенант B) видит только платформенные документы (§3.1.2.1)."""
        t = company_env
        doc_a_tenant = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
            name="Тенант A, раздел A",
        )
        doc_platform = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_platform"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
            name="Тенант A, Платформа",
        )
        doc_b = await create_company(
            db_session,
            tenant_id=t["tenant_b"].id,
            section_id=t["section_b"].id,
            author_id=t["super_b"].id,  # type: ignore[union-attr]
            name="Тенант B, раздел B",
        )
        await db_session.commit()

        items, _ = await crud_company.get_multi(
            db_session,
            user=t["user_b"],  # type: ignore[arg-type]
            tenant_id=t["tenant_b"].id,  # type: ignore[union-attr]
        )
        ids = {str(item.id) for item in items}
        assert str(doc_platform.id) in ids
        assert str(doc_a_tenant.id) not in ids
        # Раздел B не входит в section_ids роли B → невидим
        assert str(doc_b.id) not in ids

    async def test_sql_tag_filter_null_vs_empty(
        self,
        db_session: AsyncSession,
        company_env: dict,
        set_company_tag_flags,  # type: ignore[no-untyped-def]
    ) -> None:
        """SQL-фильтр: NULL и [] эквивалентны; тег-пересечение работает."""
        t = company_env
        await set_company_tag_flags(True, False)

        null_doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
            name="NULL-теги",
            or_tags=None,
        )
        empty_doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
            name="Пустые-теги",
            or_tags=[],
        )
        red_doc = await create_company(
            db_session,
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a"].id,
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
            name="Красная",
            or_tags=["red"],
        )
        await db_session.commit()

        items, _ = await crud_company.get_multi(
            db_session,
            user=t["tagged_reader_a"],  # type: ignore[arg-type]
            tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
        )
        ids = {str(item.id) for item in items}
        # tagged_reader: level 1, без FULL → безтеговые (NULL и []) не видны
        assert str(null_doc.id) not in ids
        assert str(empty_doc.id) not in ids
        assert str(red_doc.id) in ids