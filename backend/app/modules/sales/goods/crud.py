"""CRUD для товаров с блокировками (Правило №40) и контролем доступа."""
import uuid
from datetime import date, datetime, time, timedelta, timezone
from typing import Any

from sqlalchemy import and_, case, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.attributes import InstrumentedAttribute
from sqlalchemy.sql.elements import ColumnElement

from app.core.access.schemas import AccessResult, DocumentAccessView, UserProtocol
from app.core.access.service import AccessService
from app.core.crud.base import CRUDBase
from app.core.doctypes.document_base import EDITING_LOCK_TIMEOUT_MINUTES
from app.core.schemas import SortOrder
from app.core.users.models import UserModel
from app.modules.sales.goods.exceptions import (
    GoodsEditingLockedError,
    GoodsNotFoundError,
    GoodsPermissionError,
    GoodsVersionConflictError,
)
from app.modules.sales.goods.models import SalesGoodsModel
from app.modules.sales.goods.schemas import (
    SalesGoodsCreateSchema,
    SalesGoodsSortField,
    SalesGoodsUpdateSchema,
)
from app.modules.sales.item_types.models import SalesItemTypeModel


def _access_view(goods: SalesGoodsModel) -> DocumentAccessView:
    """Явный маппинг товара в контракт resolve_access (без Protocol и cast)."""
    return DocumentAccessView(
        id=goods.id,
        tenant_id=goods.tenant_id,
        section_id=goods.section_id,
        author_id=goods.author_id,
        or_tags=goods.or_tags,
        and_tags=goods.and_tags,
        doctype=goods.__tablename__,
    )


class CRUDSalesGoods(
    CRUDBase[SalesGoodsModel, SalesGoodsCreateSchema, SalesGoodsUpdateSchema]
):
    """CRUD для товаров с блокировками и контролем доступа."""

    # ==================================================================
    # ✅ РЕВИЗИЯ №18: ЕДИНЫЙ БИЛДЕР УСЛОВИЙ (гайд п.32)
    # ==================================================================

    def _list_conditions(
        self,
        *,
        access_filter: ColumnElement[bool],
        search: str | None = None,
        filter_name: str | None = None,
        filter_item_type_name: str | None = None,
        filter_item_type_id: uuid.UUID | None = None,
        filter_author_id: uuid.UUID | None = None,
        filter_section_id: uuid.UUID | None = None,
        filter_doc_status: str | None = None,
        filter_doc_number: str | None = None,
        filter_description: str | None = None,
        filter_doc_date: date | None = None,
        filter_updated_at: date | None = None,
        filter_updated_from: datetime | None = None,
        filter_updated_to: datetime | None = None,
    ) -> list[ColumnElement[bool]]:
        """Единый билдер условий для get_multi и get_position (ревизия №18)."""
        model = self.model
        conditions: list[ColumnElement[bool]] = [
            model.deleted_at.is_(None),
            access_filter,
        ]

        # ── ПОИСК ──────────────────────────────────────────────────────
        if search:
            pattern: str = f"%{search}%"
            conditions.append(
                or_(
                    model.name.ilike(pattern),
                    model.description.ilike(pattern),
                    model.doc_number.ilike(pattern),
                )
            )

        # ── ФИЛЬТРЫ КОЛОНОК ───────────────────────────────────────────
        if filter_name:
            conditions.append(model.name.ilike(f"%{filter_name}%"))
        if filter_item_type_name:
            conditions.append(
                SalesItemTypeModel.name.ilike(f"%{filter_item_type_name}%")
            )
        if filter_description:
            conditions.append(model.description.ilike(f"%{filter_description}%"))
        if filter_doc_number:
            conditions.append(model.doc_number.ilike(f"%{filter_doc_number}%"))
        if filter_doc_date:
            conditions.append(model.doc_date == filter_doc_date)

        # ── ФИЛЬТРЫ ШАПКИ ──────────────────────────────────────────────
        if filter_item_type_id:
            conditions.append(model.item_type_id == filter_item_type_id)
        if filter_author_id:
            conditions.append(model.author_id == filter_author_id)
        if filter_section_id:
            conditions.append(model.section_id == filter_section_id)
        if filter_doc_status:
            conditions.append(model.doc_status == filter_doc_status)

        # ── ФИЛЬТРЫ ДАТ ────────────────────────────────────────────────
        # Точечный день из колонки "Обновлено" (sargable-диапазон)
        if filter_updated_at is not None:
            day_start = datetime.combine(
                filter_updated_at, time.min, tzinfo=timezone.utc
            )
            day_end = day_start + timedelta(days=1)
            conditions.append(
                and_(
                    model.updated_at >= day_start,
                    model.updated_at < day_end,
                )
            )
        # ✅ Диапазон дат из шапки — datetime напрямую (не func.date)
        if filter_updated_from is not None:
            conditions.append(model.updated_at >= filter_updated_from)
        if filter_updated_to is not None:
            conditions.append(model.updated_at <= filter_updated_to)

        return conditions

    def _needs_item_type_join(
        self,
        *,
        sort_by: SalesGoodsSortField | None,
        filter_item_type_name: str | None,
    ) -> bool:
        return (
            filter_item_type_name is not None
            or sort_by == SalesGoodsSortField.item_type_name
        )

    def _needs_author_join(
        self,
        *,
        sort_by: SalesGoodsSortField | None,
    ) -> bool:
        return sort_by == SalesGoodsSortField.author_name

    # ==================================================================
    # ЕДИНЫЙ ORDER BY с tiebreaker (ревизия №18)
    # ==================================================================

    def _apply_order(
        self,
        stmt: Any,
        *,
        sort_by: SalesGoodsSortField | None,
        sort_order: SortOrder,
    ) -> Any:
        model = self.model
        ascending: bool = sort_order == SortOrder.ASC

        if sort_by == SalesGoodsSortField.item_type_name:
            order = (
                SalesItemTypeModel.name.asc()
                if ascending
                else SalesItemTypeModel.name.desc()
            ).nulls_last()
            stmt = stmt.order_by(order)
        elif sort_by == SalesGoodsSortField.author_name:
            stmt = stmt.order_by(
                UserModel.name.asc() if ascending else UserModel.name.desc()
            )
        elif sort_by == SalesGoodsSortField.updated_at:
            stmt = stmt.order_by(
                model.updated_at.asc() if ascending else model.updated_at.desc()
            )
        elif sort_by == SalesGoodsSortField.doc_status:
            # ✅ Логический порядок статусов (draft→pending→approved→active→archived)
            status_order = case(
                (model.doc_status == "draft", 1),
                (model.doc_status == "pending", 2),
                (model.doc_status == "approved", 3),
                (model.doc_status == "active", 4),
                (model.doc_status == "archived", 5),
                else_=6,
            )
            stmt = stmt.order_by(
                status_order.asc() if ascending else status_order.desc()
            )
        elif sort_by == SalesGoodsSortField.doc_number:
            stmt = stmt.order_by(
                model.doc_number.asc() if ascending else model.doc_number.desc()
            )
        elif sort_by == SalesGoodsSortField.doc_date:
            stmt = stmt.order_by(
                model.doc_date.asc() if ascending else model.doc_date.desc()
            )
        elif sort_by == SalesGoodsSortField.description:
            stmt = stmt.order_by(
                model.description.asc() if ascending else model.description.desc()
            )
        else:
            # По умолчанию (и для "name")
            stmt = stmt.order_by(
                model.name.asc() if ascending else model.name.desc()
            )

        # ✅ Tiebreaker — детерминированный порядок (ревизия №18)
        return stmt.order_by(model.id.asc())

    # ==================================================================
    # ПРЕДИКАТ «строка строго раньше целевой», зеркалит _apply_order
    # Дефолты Postgres: ASC NULLS LAST, DESC NULLS FIRST; tiebreaker id ASC.
    # ==================================================================

    def _before_predicate(
        self,
        column: InstrumentedAttribute[Any] | ColumnElement[Any],
        value: Any,
        *,
        desc: bool,
        target_id: uuid.UUID,
    ) -> ColumnElement[bool]:
        model = self.model
        if desc:
            if value is None:
                return and_(column.is_(None), model.id < target_id)
            return or_(
                column.is_(None),
                column > value,
                and_(column == value, model.id < target_id),
            )
        if value is None:
            return or_(
                column.is_not(None),
                and_(column.is_(None), model.id < target_id),
            )
        return or_(column < value, and_(column == value, model.id < target_id))

    # ==================================================================
    # СПИСОК (ТЗ §2.6 — RLS-семантика) + СОРТИРОВКА + ФИЛЬТРЫ (SQL)
    # ==================================================================

    async def get_multi(
        self,
        db: AsyncSession,
        *,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
        skip: int = 0,
        limit: int = 100,
        search: str | None = None,
        sort_by: SalesGoodsSortField | None = None,
        sort_order: SortOrder = SortOrder.ASC,
        filter_name: str | None = None,
        filter_item_type_name: str | None = None,
        filter_item_type_id: uuid.UUID | None = None,
        filter_author_id: uuid.UUID | None = None,
        filter_section_id: uuid.UUID | None = None,
        filter_doc_status: str | None = None,
        filter_doc_number: str | None = None,
        filter_description: str | None = None,
        filter_doc_date: date | None = None,
        filter_updated_at: date | None = None,
        filter_updated_from: datetime | None = None,
        filter_updated_to: datetime | None = None,
    ) -> tuple[list[SalesGoodsModel], int]:
        """
        Список товаров с контролем доступа, сортировкой и фильтрами на SQL.
        Join к sales_item_types — внутри домена sales (матрица доступа §1.3),
        используется для сортировки/фильтра по наименованию типа.
        Left join не меняет число строк (связь многие-к-одному).
        """
        model = self.model
        access_service = AccessService(db)
        access_filter = await access_service.build_access_filter(user, model)
        if access_filter is None:
            return [], 0

        conditions = self._list_conditions(
            access_filter=access_filter,
            search=search,
            filter_name=filter_name,
            filter_item_type_name=filter_item_type_name,
            filter_item_type_id=filter_item_type_id,
            filter_author_id=filter_author_id,
            filter_section_id=filter_section_id,
            filter_doc_status=filter_doc_status,
            filter_doc_number=filter_doc_number,
            filter_description=filter_description,
            filter_doc_date=filter_doc_date,
            filter_updated_at=filter_updated_at,
            filter_updated_from=filter_updated_from,
            filter_updated_to=filter_updated_to,
        )

        stmt = select(model).where(*conditions)
        count_stmt = select(func.count()).select_from(model).where(*conditions)

        need_item_type_join: bool = self._needs_item_type_join(
            sort_by=sort_by, filter_item_type_name=filter_item_type_name
        )
        need_author_join: bool = self._needs_author_join(sort_by=sort_by)

        if need_item_type_join:
            stmt = stmt.outerjoin(
                SalesItemTypeModel, model.item_type_id == SalesItemTypeModel.id
            )
            count_stmt = count_stmt.outerjoin(
                SalesItemTypeModel, model.item_type_id == SalesItemTypeModel.id
            )
        if need_author_join:
            stmt = stmt.outerjoin(UserModel, model.author_id == UserModel.id)
            count_stmt = count_stmt.outerjoin(
                UserModel, model.author_id == UserModel.id
            )

        total: int = (await db.execute(count_stmt)).scalar_one()

        stmt = self._apply_order(stmt, sort_by=sort_by, sort_order=sort_order)
        stmt = stmt.offset(skip).limit(limit)

        items: list[SalesGoodsModel] = list(
            (await db.execute(stmt)).scalars().all()
        )
        return items, total

    # ==================================================================
    # ✅ РЕВИЗИЯ №18: ПОЗИЦИЯ ЗАПИСИ (гайд п.32)
    # ==================================================================

    async def get_position(
        self,
        db: AsyncSession,
        *,
        goods_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
        search: str | None = None,
        sort_by: SalesGoodsSortField | None = None,
        sort_order: SortOrder = SortOrder.ASC,
        filter_name: str | None = None,
        filter_item_type_name: str | None = None,
        filter_item_type_id: uuid.UUID | None = None,
        filter_author_id: uuid.UUID | None = None,
        filter_section_id: uuid.UUID | None = None,
        filter_doc_status: str | None = None,
        filter_doc_number: str | None = None,
        filter_description: str | None = None,
        filter_doc_date: date | None = None,
        filter_updated_at: date | None = None,
        filter_updated_from: datetime | None = None,
        filter_updated_to: datetime | None = None,
    ) -> tuple[int | None, int]:
        """0-based позиция записи в том же наборе, что и get_multi.

        None — запись видима, но не попадает под активные фильтры/поиск.
        GoodsNotFoundError — запись не найдена или не видна (RLS §2.3).
        """
        model = self.model
        access_service = AccessService(db)
        access_filter = await access_service.build_access_filter(user, model)
        if access_filter is None:
            raise GoodsNotFoundError("Товар не найден")

        # Видимость цели — как в списке (base_where + access_filter), без фильтров колонок.
        target = (
            await db.execute(
                select(model).where(
                    model.id == goods_id,
                    model.deleted_at.is_(None),
                    access_filter,
                )
            )
        ).scalar_one_or_none()
        if target is None:
            raise GoodsNotFoundError("Товар не найден")

        conditions = self._list_conditions(
            access_filter=access_filter,
            search=search,
            filter_name=filter_name,
            filter_item_type_name=filter_item_type_name,
            filter_item_type_id=filter_item_type_id,
            filter_author_id=filter_author_id,
            filter_section_id=filter_section_id,
            filter_doc_status=filter_doc_status,
            filter_doc_number=filter_doc_number,
            filter_description=filter_description,
            filter_doc_date=filter_doc_date,
            filter_updated_at=filter_updated_at,
            filter_updated_from=filter_updated_from,
            filter_updated_to=filter_updated_to,
        )

        need_item_type_join: bool = self._needs_item_type_join(
            sort_by=sort_by, filter_item_type_name=filter_item_type_name
        )
        need_author_join: bool = self._needs_author_join(sort_by=sort_by)
        join_for_sort_item_type: bool = sort_by == SalesGoodsSortField.item_type_name
        join_for_sort_author: bool = sort_by == SalesGoodsSortField.author_name

        total_stmt = select(func.count()).select_from(model).where(*conditions)
        if need_item_type_join:
            total_stmt = total_stmt.outerjoin(
                SalesItemTypeModel, model.item_type_id == SalesItemTypeModel.id
            )
        if need_author_join:
            total_stmt = total_stmt.outerjoin(
                UserModel, model.author_id == UserModel.id
            )
        total: int = (await db.execute(total_stmt)).scalar_one()

        # Проверка: запись входит в отфильтрованный набор?
        in_set_stmt = select(model.id).where(model.id == goods_id, *conditions)
        if need_item_type_join:
            in_set_stmt = in_set_stmt.outerjoin(
                SalesItemTypeModel, model.item_type_id == SalesItemTypeModel.id
            )
        if need_author_join:
            in_set_stmt = in_set_stmt.outerjoin(
                UserModel, model.author_id == UserModel.id
            )
        if (await db.execute(in_set_stmt)).first() is None:
            return None, total

        descending: bool = sort_order == SortOrder.DESC
        before: ColumnElement[bool]
        if sort_by == SalesGoodsSortField.item_type_name:
            # ✅ Отдельный SELECT вместо target.item_type.name — устраняет
            # MissingGreenlet (lazy-load relationship в async).
            item_type_name: str | None = (
                await db.execute(
                    select(SalesItemTypeModel.name).where(
                        SalesItemTypeModel.id == target.item_type_id
                    )
                )
            ).scalar_one_or_none()
            before = self._before_predicate(
                SalesItemTypeModel.name,
                item_type_name,
                desc=descending,
                target_id=goods_id,
            )
        elif sort_by == SalesGoodsSortField.author_name:
            author_name: str | None = (
                await db.execute(
                    select(UserModel.name).where(UserModel.id == target.author_id)
                )
            ).scalar_one_or_none()
            before = self._before_predicate(
                UserModel.name,
                author_name,
                desc=descending,
                target_id=goods_id,
            )
        elif sort_by == SalesGoodsSortField.updated_at:
            before = self._before_predicate(
                model.updated_at,
                target.updated_at,
                desc=descending,
                target_id=goods_id,
            )
        elif sort_by == SalesGoodsSortField.doc_status:
            # ✅ Зеркалит case()-порядок из _apply_order
            status_order = case(
                (model.doc_status == "draft", 1),
                (model.doc_status == "pending", 2),
                (model.doc_status == "approved", 3),
                (model.doc_status == "active", 4),
                (model.doc_status == "archived", 5),
                else_=6,
            )
            target_status_order: int = {
                "draft": 1, "pending": 2, "approved": 3,
                "active": 4, "archived": 5,
            }.get(target.doc_status, 6)
            before = self._before_predicate(
                status_order,
                target_status_order,
                desc=descending,
                target_id=goods_id,
            )
        elif sort_by == SalesGoodsSortField.doc_number:
            before = self._before_predicate(
                model.doc_number,
                target.doc_number,
                desc=descending,
                target_id=goods_id,
            )
        elif sort_by == SalesGoodsSortField.doc_date:
            before = self._before_predicate(
                model.doc_date,
                target.doc_date,
                desc=descending,
                target_id=goods_id,
            )
        elif sort_by == SalesGoodsSortField.description:
            before = self._before_predicate(
                model.description,
                target.description,
                desc=descending,
                target_id=goods_id,
            )
        else:
            # По умолчанию (и для "name")
            before = self._before_predicate(
                model.name,
                target.name,
                desc=descending,
                target_id=goods_id,
            )

        position_stmt = (
            select(func.count()).select_from(model).where(*conditions, before)
        )
        if need_item_type_join or join_for_sort_item_type:
            position_stmt = position_stmt.outerjoin(
                SalesItemTypeModel, model.item_type_id == SalesItemTypeModel.id
            )
        if need_author_join or join_for_sort_author:
            position_stmt = position_stmt.outerjoin(
                UserModel, model.author_id == UserModel.id
            )
        position: int = (await db.execute(position_stmt)).scalar_one() or 0
        return position, total

    # ==================================================================
    # ОДИН ДОКУМЕНТ С ПОЛНОЙ ПРОВЕРКОЙ ЧЕРЕЗ AccessService.resolve_access
    # ==================================================================

    async def get_for_user(
        self,
        db: AsyncSession,
        *,
        goods_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> SalesGoodsModel | None:
        """
        Получение товара с проверкой видимости.

        Если пользователь не имеет права чтения, возвращаем None.
        Роутер должен превратить это в 404.
        """
        model = self.model

        stmt = select(model).where(
            model.id == goods_id,
            model.deleted_at.is_(None),
        )

        if not is_superadmin:
            stmt = stmt.where(model.tenant_id == tenant_id)

        goods = (await db.execute(stmt)).scalar_one_or_none()
        if goods is None:
            return None

        access_service = AccessService(db)

        access: AccessResult = await access_service.resolve_access(
            user, _access_view(goods)
        )

        if not access.visible:
            return None

        return goods

    # ==================================================================
    # БЛОКИРОВКИ (Правило №40, части 3–4) + контроль доступа
    # ==================================================================

    async def acquire_editing_lock(
        self,
        db: AsyncSession,
        *,
        goods_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> SalesGoodsModel:
        """Атомарный захват блокировки редактирования."""
        model = self.model

        goods = await self.get_for_user(
            db,
            goods_id=goods_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if goods is None:
            raise GoodsNotFoundError("Товар не найден")

        access_service = AccessService(db)

        access: AccessResult = await access_service.resolve_access(
            user, _access_view(goods)
        )

        # Блокировка нужна только для редактирования.
        # Пользователь с read-only доступом не должен захватывать lock.
        if access.level < 2:
            raise GoodsPermissionError("Нет права на редактирование товара")

        now = datetime.now(timezone.utc)
        cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES)

        # ✅ Правило №40, часть 3.2: РОВНО ДВА условия для захвата
        conditions: list[ColumnElement[bool]] = [
            model.id == goods_id,
            model.deleted_at.is_(None),
            or_(
                model.editing_by_user_id.is_(None),  # свободно
                model.editing_since < cutoff,        # истекло
            ),
        ]

        if not is_superadmin:
            conditions.append(model.tenant_id == tenant_id)

        stmt = (
            update(model)
            .where(*conditions)
            .values(editing_by_user_id=user_id, editing_since=now)
            .returning(model.id)
        )

        locked_id = (await db.execute(stmt)).scalar_one_or_none()
        if locked_id is None:
            goods = await self.get_for_user(
                db,
                goods_id=goods_id,
                user=user,
                tenant_id=tenant_id,
                is_superadmin=is_superadmin,
            )
            if goods is None:
                raise GoodsNotFoundError("Товар не найден")

            raise GoodsEditingLockedError("Товар уже редактируется")

        goods = await self.get_for_user(
            db,
            goods_id=goods_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if goods is None:
            raise GoodsNotFoundError("Товар не найден")

        await db.flush()
        await db.refresh(goods)
        return goods

    async def release_editing_lock(
        self,
        db: AsyncSession,
        *,
        goods_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> SalesGoodsModel:
        """Освобождение блокировки владельцем или суперадмином."""
        goods = await self.get_for_user(
            db,
            goods_id=goods_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if goods is None:
            raise GoodsNotFoundError("Товар не найден")

        if (
            not is_superadmin
            and goods.editing_by_user_id is not None
            and goods.editing_by_user_id != user_id
        ):
            raise GoodsEditingLockedError(
                "Блокировка принадлежит другому пользователю"
            )

        goods.editing_by_user_id = None
        goods.editing_since = None

        await db.flush()
        await db.refresh(goods)
        return goods

    # ==================================================================
    # СОХРАНЕНИЕ С ВЕРСИЕЙ (Правило №40, часть 5) + контроль доступа
    # ==================================================================

    async def save_with_version(
        self,
        db: AsyncSession,
        *,
        goods_id: uuid.UUID,
        obj_in: SalesGoodsUpdateSchema,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> SalesGoodsModel:
        """Сохранение с проверкой версии, блокировки и права изменения."""
        model = self.model

        goods = await self.get_for_user(
            db,
            goods_id=goods_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if goods is None:
            raise GoodsNotFoundError("Товар не найден")

        access_service = AccessService(db)

        access: AccessResult = await access_service.resolve_access(
            user, _access_view(goods)
        )

        # Изменение разрешено только при уровне >= 2.
        if access.level < 2:
            raise GoodsPermissionError("Нет права на редактирование товара")

        # ✅ Правило №40, часть 5.2: ЖЁСТКАЯ проверка пессимистической блокировки
        if (
            goods.editing_by_user_id is not None
            and goods.editing_by_user_id != user_id
            and not is_superadmin
        ):
            now = datetime.now(timezone.utc)
            cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES)

            if goods.editing_since is None or goods.editing_since > cutoff:
                raise GoodsEditingLockedError(
                    "Товар заблокирован другим пользователем для редактирования"
                )

        values: dict[str, object] = obj_in.model_dump(
            exclude_unset=True,
            exclude={"version"},
        )
        values["version"] = model.version + 1
        values["updated_at"] = func.now()
        values["updated_by_user_id"] = user_id
        values["editing_by_user_id"] = None
        values["editing_since"] = None

        conditions: list[ColumnElement[bool]] = [
            model.id == goods_id,
            model.version == obj_in.version,
            model.deleted_at.is_(None),
        ]

        if not is_superadmin:
            conditions.append(model.tenant_id == tenant_id)

        stmt = (
            update(model)
            .where(*conditions)
            .values(**values)
            .returning(model.id)
        )

        updated_id = (await db.execute(stmt)).scalar_one_or_none()
        if updated_id is None:
            raise GoodsVersionConflictError(
                "Товар изменён другим пользователем. Обновите данные."
            )

        await db.flush()
        await db.refresh(goods)
        return goods

    # ==================================================================
    # МЯГКОЕ УДАЛЕНИЕ (Правило №40, часть 6) + контроль доступа
    # ==================================================================

    async def mark_deleted(
        self,
        db: AsyncSession,
        *,
        goods_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> SalesGoodsModel:
        """Мягкое удаление с проверкой блокировки и can_delete."""
        goods = await self.get_for_user(
            db,
            goods_id=goods_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if goods is None:
            raise GoodsNotFoundError("Товар не найден")

        access_service = AccessService(db)

        access: AccessResult = await access_service.resolve_access(
            user, _access_view(goods)
        )

        if not access.can_delete:
            raise GoodsNotFoundError("Товар не найден")

        # ✅ Правило №40, часть 6.1: проверка блокировки перед удалением
        if (
            goods.editing_by_user_id is not None
            and goods.editing_by_user_id != user_id
            and not is_superadmin
        ):
            now = datetime.now(timezone.utc)
            cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES)

            if goods.editing_since is None or goods.editing_since > cutoff:
                raise GoodsEditingLockedError(
                    "Товар заблокирован другим пользователем и не может быть удалён"
                )

        goods.deleted_at = datetime.now(timezone.utc)
        goods.deleted_by_user_id = user_id
        goods.updated_by_user_id = user_id
        goods.editing_by_user_id = None
        goods.editing_since = None
        goods.version = goods.version + 1

        await db.flush()
        await db.refresh(goods)
        return goods


crud_goods = CRUDSalesGoods(SalesGoodsModel)