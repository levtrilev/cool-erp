"""Фиксация SQL build_access_filter (compile(literal_binds=True)) — шаг 0 плана.

Цель (doc/concepts/pyright_mode_revision.md, §4): зафиксировать структуру
SQL-фильтра видимости так, чтобы будущий рефакторинг №44 (идиоматический
SQLAlchemy вместо or_(is_(None), op("=")(cast([], ARRAY)))) дал дифф
не более чем в одном предикате — любое смещение структуры становится
явным падением теста.

Дополнительно — прогон на фикстуре: NULL, [], непустой, смешанный (§6.6/§6.7)
на уровне SQL через crud_goods.get_multi.
"""

import pytest
from sqlalchemy import select
from sqlalchemy.dialects import postgresql
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.core.access.service import AccessService
from app.modules.sales.goods.crud import crud_goods
from app.modules.sales.goods.models import SalesGoodsModel

from tests.test_sales.conftest import create_goods

# Стабильные фрагменты рендера postgresql-dialect с literal_binds
TENANT_PREDICATE = "public.sales_goods.tenant_id ="
PLATFORM_SUBQUERY = "public.sections.section_type = 'platform'"
SECTION_IN = "public.sales_goods.section_id IN ("
EMPTY_ARRAY = "CAST(ARRAY[] AS VARCHAR[])"
OR_IS_NULL = "public.sales_goods.or_tags IS NULL"
AND_IS_NULL = "public.sales_goods.and_tags IS NULL"


def _compile_sql(expr: ColumnElement[bool]) -> str:
    stmt = select(SalesGoodsModel.id).where(expr)
    return str(
        stmt.compile(
            dialect=postgresql.dialect(),
            compile_kwargs={"literal_binds": True},
        )
    )


@pytest.mark.asyncio
class TestSqlPinning:
    """Структурная фиксация скомпилированного SQL (без привязки к UUID-значениям)."""

    async def test_no_switches_tenant_and_sections_only(
        self, db_session: AsyncSession, goods_env: dict
    ) -> None:
        """Переключатели выкл: тенант с исключением platform + разделы; тегов в SQL нет."""
        t = goods_env
        expr = await AccessService(db_session).build_access_filter(
            t["editor_a"], SalesGoodsModel  # type: ignore[arg-type]
        )
        assert expr is not None

        sql = _compile_sql(expr)
        assert TENANT_PREDICATE in sql
        assert PLATFORM_SUBQUERY in sql  # исключение platform (§3.1.2.1)
        assert SECTION_IN in sql
        assert "&&" not in sql
        assert "<@" not in sql
        assert "IS NULL" not in sql

    async def test_or_switch_empty_tags_predicate(
        self,
        db_session: AsyncSession,
        goods_env: dict,
        set_doctype_tag_flags,  # type: ignore[no-untyped-def]
    ) -> None:
        """or-включён, у пользователя нет тегов: tags_pass = «or_tags пусты» (§6.6)."""
        t = goods_env
        await set_doctype_tag_flags(True, False)

        expr = await AccessService(db_session).build_access_filter(
            t["editor_a"], SalesGoodsModel  # type: ignore[arg-type]
        )
        assert expr is not None

        sql = _compile_sql(expr)
        assert OR_IS_NULL in sql
        assert f"public.sales_goods.or_tags = {EMPTY_ARRAY}" in sql
        # Пользователь без тегов → оператор пересечения не добавляется
        assert "&&" not in sql
        assert "<@" not in sql

    async def test_tagged_user_gets_intersection_and_subset_operators(
        self,
        db_session: AsyncSession,
        goods_env: dict,
        set_doctype_tag_flags,  # type: ignore[no-untyped-def]
    ) -> None:
        """Пользователь с тегами: or → && (пересечение), and → <@ (подмножество) (§6.7)."""
        t = goods_env
        await set_doctype_tag_flags(True, True)

        expr = await AccessService(db_session).build_access_filter(
            t["tagged_reader_a"], SalesGoodsModel  # type: ignore[arg-type]
        )
        assert expr is not None

        sql = _compile_sql(expr)
        assert "public.sales_goods.or_tags && ARRAY['red']" in sql
        assert "public.sales_goods.and_tags <@ ARRAY['red']" in sql
        # «Нет тегов» (§6.6) присутствует в обоих измерениях
        assert OR_IS_NULL in sql
        assert AND_IS_NULL in sql

    async def test_superadmin_has_no_tenant_predicate(
        self, db_session: AsyncSession, goods_env: dict
    ) -> None:
        """Суперадмин проходит те же слои кроме тенанта (§2.5, §3.1.3)."""
        t = goods_env
        expr = await AccessService(db_session).build_access_filter(
            t["super_b"], SalesGoodsModel  # type: ignore[arg-type]
        )
        assert expr is not None

        sql = _compile_sql(expr)
        assert TENANT_PREDICATE not in sql
        assert PLATFORM_SUBQUERY not in sql
        assert SECTION_IN in sql

    async def test_no_readable_sections_returns_none(
        self, db_session: AsyncSession, goods_env: dict
    ) -> None:
        """Роль без читаемых разделов → фильтр None (доступа нет вообще)."""
        t = goods_env
        expr = await AccessService(db_session).build_access_filter(
            t["nosec_a"], SalesGoodsModel  # type: ignore[arg-type]
        )
        assert expr is None


@pytest.mark.asyncio
class TestMixedTagFixtures:
    """Прогон на фикстуре: NULL, [], непустой, смешанный — через SQL-фильтр (get_multi)."""

    async def test_mixed_documents_visibility(
        self,
        db_session: AsyncSession,
        goods_env: dict,
        set_doctype_tag_flags,  # type: ignore[no-untyped-def]
    ) -> None:
        """Оба переключателя включены; видимость строится по §6.6/§6.7 на уровне SQL."""
        t = goods_env
        await set_doctype_tag_flags(True, True)

        common = dict(
            tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
            section_id=t["section_a"].id,  # type: ignore[union-attr]
            author_id=t["admin_a"].id,  # type: ignore[union-attr]
        )
        match = await create_goods(
            db_session, name="Совпадение", **common,  # type: ignore[arg-type]
            or_tags=["red"], and_tags=["red"],
        )
        or_mismatch = await create_goods(
            db_session, name="or-не-совпал", **common,  # type: ignore[arg-type]
            or_tags=["blue"], and_tags=["red"],
        )
        or_null = await create_goods(
            db_session, name="or-NULL", **common,  # type: ignore[arg-type]
            or_tags=None, and_tags=["red"],
        )
        and_empty = await create_goods(
            db_session, name="and-пусто", **common,  # type: ignore[arg-type]
            or_tags=["red"], and_tags=[],
        )
        await db_session.commit()

        # tagged_reader_a: tags=["red"], уровень 1 (без FULL)
        items, _ = await crud_goods.get_multi(
            db_session,
            user=t["tagged_reader_a"],  # type: ignore[arg-type]
            tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
        )
        ids = {str(item.id) for item in items}
        # Видим только документ, прошедший обе проверки (§6.7)
        assert str(match.id) in ids
        assert str(or_mismatch.id) not in ids  # or ∩ user_tags = ∅
        # «Нет тегов» по §6.6 (одно из измерений пусто) → нужен FULL → не виден
        assert str(or_null.id) not in ids
        assert str(and_empty.id) not in ids

        # admin_a: без тегов, уровень FULL.
        # Пользователь без тегов проходит только «пустые» документы (§6.7):
        # заполненный or_tags/and_tags проваливает tags_pass → невидим.
        items, _ = await crud_goods.get_multi(
            db_session,
            user=t["admin_a"],  # type: ignore[arg-type]
            tenant_id=t["tenant_a"].id,  # type: ignore[union-attr]
        )
        ids = {str(item.id) for item in items}
        assert str(or_null.id) in ids  # or пусто → untagged → FULL → виден
        assert str(and_empty.id) in ids  # and пусто → untagged → FULL → виден
        assert str(match.id) not in ids
        assert str(or_mismatch.id) not in ids