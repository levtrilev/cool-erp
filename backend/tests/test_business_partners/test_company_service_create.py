"""Characterization-тесты CompanyService.create — поток несохранённого документа.

Зеркало tests/test_sales/test_goods_service_create.py для контрольного модуля
companies: create() вызывает resolve_access на модели до сохранения (view.id=None).

Отличие от goods (зафиксировано намеренно): CompanyService.create НЕ проверяет
user_id != user.id — проверка одна: тенант (§3.1) и уровень >= 2.
"""

import uuid

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.access.service import AccessService
from app.core.events.models import CoreOutboxModel
from app.modules.business_partners.companies.crud import _access_view
from app.modules.business_partners.companies.models import BpCompanyModel
from app.modules.business_partners.companies.schemas import BpCompanyCreateSchema
from app.modules.business_partners.companies.service import company_service

CREATE_DENIED = "Нет права на создание компании"


def _create_schema(
    section_id: uuid.UUID, **overrides: object
) -> BpCompanyCreateSchema:
    data: dict[str, object] = {"name": "Новая компания", "section_id": section_id}
    data.update(overrides)
    return BpCompanyCreateSchema(**data)


@pytest.mark.asyncio
class TestCompanyServiceCreate:
    async def test_editor_level_2_can_create(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        """Уровень 2 (редактор) — создание разрешено; документ сохраняется с контрактом."""
        t = company_env
        editor = t["editor_a"]  # type: ignore[union-attr]

        created = await company_service.create(
            db_session,
            obj_in=_create_schema(t["section_a"].id),  # type: ignore[union-attr]
            user=editor,  # type: ignore[arg-type]
            user_id=editor.id,  # type: ignore[union-attr]
            current_tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
        )

        assert created.id is not None
        assert created.author_id == editor.id  # type: ignore[union-attr]
        assert created.created_by_user_id == editor.id  # type: ignore[union-attr]
        assert created.tenant_id == t["tenant_a"].id  # type: ignore[union-attr]
        assert created.version == 1

        # У роли редактора нет author-флага → уровень собственного документа = 2
        result = await AccessService(db_session).resolve_access(
            editor,  # type: ignore[arg-type]
            _access_view(created),
        )
        assert result.visible is True
        assert result.level == 2

    async def test_author_role_can_create_own_document(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        """Роль только с author-флагом: свой документ → уровень 3 → создание разрешено."""
        t = company_env
        author = t["author_a"]  # type: ignore[union-attr]

        created = await company_service.create(
            db_session,
            obj_in=_create_schema(t["section_a"].id),  # type: ignore[union-attr]
            user=author,  # type: ignore[arg-type]
            user_id=author.id,  # type: ignore[union-attr]
            current_tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
        )

        assert created.author_id == author.id  # type: ignore[union-attr]
        result = await AccessService(db_session).resolve_access(
            author,  # type: ignore[arg-type]
            _access_view(created),
        )
        assert result.visible is True
        assert result.level == 3
        assert result.can_delete is True

    async def test_reader_level_1_cannot_create(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        """Уровень 1 (читатель) — отказ."""
        t = company_env
        reader = t["reader_a"]  # type: ignore[union-attr]

        with pytest.raises(PermissionError, match=CREATE_DENIED):
            await company_service.create(
                db_session,
                obj_in=_create_schema(t["section_a"].id),  # type: ignore[union-attr]
                user=reader,  # type: ignore[arg-type]
                user_id=reader.id,  # type: ignore[union-attr]
                current_tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
            )

    async def test_role_without_sections_cannot_create(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        """Роль без разделов (§4.2.1) — создание запрещено."""
        t = company_env
        nosec = t["nosec_a"]  # type: ignore[union-attr]

        with pytest.raises(PermissionError, match=CREATE_DENIED):
            await company_service.create(
                db_session,
                obj_in=_create_schema(t["section_a"].id),  # type: ignore[union-attr]
                user=nosec,  # type: ignore[arg-type]
                user_id=nosec.id,  # type: ignore[union-attr]
                current_tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
            )

    async def test_cross_tenant_without_superadmin_rejected(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        """Тенант чужой организации без флага суперадмина — отказ (§3.1)."""
        t = company_env
        editor = t["editor_a"]  # type: ignore[union-attr]

        with pytest.raises(PermissionError, match="Нет доступа к другой организации"):
            await company_service.create(
                db_session,
                obj_in=_create_schema(
                    t["section_a"].id,  # type: ignore[union-attr]
                    tenant_id=t["tenant_b"].id,  # type: ignore[union-attr]
                ),
                user=editor,  # type: ignore[arg-type]
                user_id=editor.id,  # type: ignore[union-attr]
                current_tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
            )

    async def test_superadmin_can_create_in_other_tenant(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        """Суперадмин проходит слои кроме тенанта (§2.5) — создаёт в чужом тенанте."""
        t = company_env
        super_b = t["super_b"]  # type: ignore[union-attr]

        created = await company_service.create(
            db_session,
            obj_in=_create_schema(
                t["section_a"].id,  # type: ignore[union-attr]
                tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
            ),
            user=super_b,  # type: ignore[arg-type]
            user_id=super_b.id,  # type: ignore[union-attr]
            current_tenant_id=t["tenant_b"].id,  # type: ignore[union-attr]
            is_superadmin=True,
        )

        assert created.tenant_id == t["tenant_a"].id  # type: ignore[union-attr]
        assert created.author_id == super_b.id  # type: ignore[union-attr]

    async def test_unsaved_view_id_none_resolves(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        """Прямая фиксация deviaции: view несохранённой модели (id=None) вычисляет доступ."""
        t = company_env
        editor = t["editor_a"]  # type: ignore[union-attr]

        company = BpCompanyModel(
            name="Несохранённая",
            tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
            section_id=t["section_a"].id,  # type: ignore[union-attr]
            author_id=editor.id,  # type: ignore[union-attr]
        )
        view = _access_view(company)
        assert view.id is None

        result = await AccessService(db_session).resolve_access(
            editor,  # type: ignore[arg-type]
            view,
        )
        assert result.visible is True
        assert result.level == 2

    async def test_created_event_published_with_access_contract(
        self, db_session: AsyncSession, company_env: dict
    ) -> None:
        """Событие создания содержит полный контракт доступа (§4.10.4): 5 полей."""
        t = company_env
        editor = t["editor_a"]  # type: ignore[union-attr]

        created = await company_service.create(
            db_session,
            obj_in=_create_schema(t["section_a"].id),  # type: ignore[union-attr]
            user=editor,  # type: ignore[arg-type]
            user_id=editor.id,  # type: ignore[union-attr]
            current_tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
        )

        events = (
            await db_session.execute(
                select(CoreOutboxModel).where(
                    CoreOutboxModel.aggregate_id == created.id
                )
            )
        ).scalars().all()

        assert len(events) == 1
        event = events[0]
        assert event.event_type == "business_partners.company.created"
        for field in ("tenant_id", "section_id", "author_id", "or_tags", "and_tags"):
            assert field in event.payload, f"В контракте события нет поля {field}"