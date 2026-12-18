"""Фикстуры characterization-тестов модуля business_partners.companies.

Контрольный модуль для тиражирования матрицы тестов goods (tests/test_sales).
Доменно-агностичные хелперы переиспользуются из tests/test_sales/conftest.py.
"""

import uuid

import pytest_asyncio
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.doctypes.models import DoctypeModel
from app.core.sections.models import SectionType
from app.modules.business_partners.companies.models import BpCompanyModel

from tests.test_sales.conftest import (
    _permission,
    _role,
    _section,
    _tenant,
    _user,
)

COMPANY_DOCTYPE = "bp_companies"


async def create_company(
    db: AsyncSession,
    *,
    tenant_id: uuid.UUID,
    section_id: uuid.UUID,
    author_id: uuid.UUID,
    name: str = "Тестовая компания",
    or_tags: list[str] | None = None,
    and_tags: list[str] | None = None,
) -> BpCompanyModel:
    """Создаёт компанию напрямую в БД (независимо от CRUD/API)."""
    company = BpCompanyModel(
        name=name,
        tenant_id=tenant_id,
        section_id=section_id,
        author_id=author_id,
        version=1,
        doc_status="draft",
        or_tags=or_tags,
        and_tags=and_tags,
    )
    db.add(company)
    await db.flush()
    await db.refresh(company)
    return company


@pytest_asyncio.fixture
async def company_env(db_session: AsyncSession) -> dict[str, object]:
    """
    Структура для тестов companies: тенанты, разделы, роли, permissions
    (doctype bp_companies), пользователи. Идемпотентна.
    """
    db = db_session

    tenant_a = await _tenant(db, "Company Тенант A")
    tenant_b = await _tenant(db, "Company Тенант B")

    section_a = await _section(
        db, "Company Общий-Тенант A", SectionType.TENANT_DEFAULT, tenant_a.id
    )
    section_b = await _section(
        db, "Company Общий-Тенант B", SectionType.TENANT_DEFAULT, tenant_b.id
    )
    # Платформенный раздел переиспользуется (не создаётся второй)
    section_platform = await _section(
        db, "Company Общий", SectionType.PLATFORM, None
    )
    section_x = await _section(
        db, "Company Раздел X", SectionType.CUSTOM, tenant_a.id
    )

    # --- Роли и permissions (doctype bp_companies) -----------------------
    role_admin_a = await _role(
        db, "Company Админ A", tenant_a.id, [section_a.id, section_platform.id]
    )
    await _permission(
        db, role_admin_a, doctype=COMPANY_DOCTYPE,
        full_access=True, author=True, reader=True,
        editor=True, can_delete=True,
    )

    role_editor_a = await _role(
        db, "Company Редактор A", tenant_a.id, [section_a.id]
    )
    await _permission(
        db, role_editor_a, doctype=COMPANY_DOCTYPE, editor=True, reader=True
    )

    role_reader_a = await _role(
        db, "Company Читатель A", tenant_a.id, [section_a.id]
    )
    await _permission(db, role_reader_a, doctype=COMPANY_DOCTYPE, reader=True)

    role_author_a = await _role(
        db, "Company Автор A", tenant_a.id, [section_a.id]
    )
    # Только author: не-автор чужих документов не получает даже reader
    await _permission(db, role_author_a, doctype=COMPANY_DOCTYPE, author=True)

    role_nosec_a = await _role(
        db, "Company Без разделов A", tenant_a.id, []
    )
    await _permission(
        db, role_nosec_a, doctype=COMPANY_DOCTYPE, full_access=True
    )

    role_tagged_reader_a = await _role(
        db, "Company Читатель с тегами A", tenant_a.id, [section_a.id]
    )
    await _permission(
        db, role_tagged_reader_a, doctype=COMPANY_DOCTYPE, reader=True
    )

    role_other_doctype_a = await _role(
        db, "Company Чужой домен A", tenant_a.id, [section_a.id]
    )
    await _permission(
        db, role_other_doctype_a, doctype="sales_goods",
        full_access=True, reader=True,
    )

    role_b = await _role(
        db, "Company Роль B", tenant_b.id, [section_platform.id, section_a.id]
    )
    await _permission(
        db, role_b, doctype=COMPANY_DOCTYPE, full_access=True, reader=True
    )

    # --- Пользователи -----------------------------------------------------
    admin_a = await _user(db, "company_admin_a@test.org", tenant_a.id, [role_admin_a.id])
    editor_a = await _user(db, "company_editor_a@test.org", tenant_a.id, [role_editor_a.id])
    reader_a = await _user(db, "company_reader_a@test.org", tenant_a.id, [role_reader_a.id])
    author_a = await _user(db, "company_author_a@test.org", tenant_a.id, [role_author_a.id])
    nosec_a = await _user(db, "company_nosec_a@test.org", tenant_a.id, [role_nosec_a.id])
    tagged_reader_a = await _user(
        db, "company_tagged_reader_a@test.org", tenant_a.id,
        [role_tagged_reader_a.id], tags=["red"],
    )
    noperm_a = await _user(db, "company_noperm_a@test.org", tenant_a.id, [role_other_doctype_a.id])

    user_b = await _user(db, "company_user_b@test.org", tenant_b.id, [role_b.id])
    super_b = await _user(
        db, "company_super_b@test.org", tenant_b.id, [role_b.id], is_superadmin=True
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
    }


@pytest_asyncio.fixture
async def set_company_tag_flags(db_session: AsyncSession):
    """Устанавливает переключатели тегов doctype bp_companies; сбрасывает после теста."""

    async def _set(or_enforced: bool, and_enforced: bool) -> None:
        doctype_model = (
            await db_session.execute(
                select(DoctypeModel).where(DoctypeModel.doctype == COMPANY_DOCTYPE)
            )
        ).scalar_one()
        doctype_model.apply_or_tags = or_enforced
        doctype_model.apply_and_tags = and_enforced
        await db_session.commit()

    yield _set
    await _set(False, False)