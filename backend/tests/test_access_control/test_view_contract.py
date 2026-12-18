"""Контракт DocumentAccessView и ранние ветки отказа resolve_access.

Покрывают две осознанные deviaции от эскиза (отчёт в
doc/concepts/pyright_mode_revision.md, раздел «Итоги шага 2»):
1. section_type не входит во view — раздел грузится внутри resolve_access
   через _get_section(view.section_id); ветка «раздел не найден → отказ»
   сохраняется и должна быть зафиксирована тестом.
2. id: uuid.UUID | None — у несохранённых документов id=None; ШАГ 8
   (делегирование) не реализован, поэтому id на результат не влияет.

Плюс ранние ветки отказа §8.2, не покрытые матрицей доменных тестов:
doctype не зарегистрирован в реестре (ШАГ 5).
"""

import dataclasses
import uuid

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.access.schemas import (
    AccessSource,
    DocumentAccessView,
)
from app.core.access.service import AccessService

from tests.test_sales.conftest import _permission, _role, _user

GHOST_DOCTYPE = "ghost_doctype_contract_test"


def _view(
    *,
    tenant_id: uuid.UUID,
    section_id: uuid.UUID,
    author_id: uuid.UUID,
    doctype: str = "sales_goods",
    id: uuid.UUID | None = None,
    or_tags: list[str] | None = None,
    and_tags: list[str] | None = None,
) -> DocumentAccessView:
    return DocumentAccessView(
        id=id,
        tenant_id=tenant_id,
        section_id=section_id,
        author_id=author_id,
        or_tags=or_tags,
        and_tags=and_tags,
        doctype=doctype,
    )


@pytest.mark.asyncio
class TestViewContract:
    """Чистые свойства контракта входа resolve_access."""

    async def test_view_is_frozen(self) -> None:
        """View неизменяем: попытка записи поля → FrozenInstanceError."""
        view = _view(
            tenant_id=uuid.uuid4(),
            section_id=uuid.uuid4(),
            author_id=uuid.uuid4(),
        )
        with pytest.raises(dataclasses.FrozenInstanceError):
            view.tenant_id = uuid.uuid4()  # type: ignore[misc]

    async def test_view_requires_all_fields(self) -> None:
        """Пропущено поле при конструировании → TypeError (поля проверяются в точке вызова)."""
        with pytest.raises(TypeError):
            DocumentAccessView(  # type: ignore[call-arg]
                id=None,
                tenant_id=uuid.uuid4(),
                section_id=uuid.uuid4(),
                author_id=uuid.uuid4(),
                or_tags=None,
                and_tags=None,
            )  # нет doctype

    async def test_id_not_used_by_algorithm_yet(
        self, db_session: AsyncSession, access_test_data: dict
    ) -> None:
        """ШАГ 8 (делегирование) не реализован: id=None и id=uuid дают одинаковый результат."""
        t = access_test_data
        admin = t["admin_a"]
        base = dict(
            tenant_id=t["tenant_a"].id,
            section_id=t["section_a_default"].id,
            author_id=admin.id,
        )
        service = AccessService(db_session)

        with_id = await service.resolve_access(admin, _view(id=uuid.uuid4(), **base))  # type: ignore[arg-type]
        without_id = await service.resolve_access(admin, _view(id=None, **base))  # type: ignore[arg-type]

        assert with_id == without_id
        # Контроль: view валиден и даёт полный доступ (роль «Админ A», section_a_default)
        assert with_id.visible is True
        assert with_id.level == 4


@pytest.mark.asyncio
class TestEarlyDenyBranches:
    """Ветки отказа до тег-слоя: раздел не найден, doctype не зарегистрирован."""

    async def test_unknown_section_denied(
        self, db_session: AsyncSession, access_test_data: dict
    ) -> None:
        """Deviation 1: раздел грузится внутри resolve_access; не найден → отказ.

        admin_a обладает полным доступом к «Общий-Тенант A», но view указывает
        на несуществующий раздел — отказ происходит ДО слоя ролей.
        """
        t = access_test_data
        admin = t["admin_a"]

        result = await AccessService(db_session).resolve_access(
            admin,  # type: ignore[arg-type]
            _view(
                tenant_id=t["tenant_a"].id,
                section_id=uuid.uuid4(),  # раздела нет в БД
                author_id=admin.id,
            ),
        )

        assert result.visible is False
        assert result.level == 0
        assert result.can_delete is False
        assert result.source == AccessSource.NONE.value

    async def test_unknown_doctype_denied(
        self, db_session: AsyncSession, access_test_data: dict
    ) -> None:
        """ШАГ 5: permission и роли есть, но doctype не зарегистрирован → отказ.

        Роль/permission/пользователь создаются flush-ом (без commit) и
        откатываются после теста.
        """
        t = access_test_data

        role = await _role(
            db_session,
            "View Contract Ghost A",
            t["tenant_a"].id,
            [t["section_a_default"].id],
        )
        await _permission(db_session, role, doctype=GHOST_DOCTYPE, reader=True)
        user = await _user(
            db_session, "view_ghost_a@test.org", t["tenant_a"].id, [role.id]
        )

        result = await AccessService(db_session).resolve_access(
            user,  # type: ignore[arg-type]
            _view(
                tenant_id=t["tenant_a"].id,
                section_id=t["section_a_default"].id,
                author_id=user.id,
                doctype=GHOST_DOCTYPE,
            ),
        )

        # Уровень 1 достигнут, но реестр doctypes не содержит GHOST_DOCTYPE → отказ
        assert result.visible is False
        assert result.level == 0
        assert result.source == AccessSource.NONE.value