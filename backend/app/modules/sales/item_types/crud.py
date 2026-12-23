# backend/app/modules/sales/item_types/crud.py
"""
CRUD типов номенклатуры.
Контроль доступа через AccessService, двойные блокировки (Правило №40),
flush в CRUD / commit в роутере (Правило №31).

✅ Ревизия №18 (гайд п.32):
- _list_conditions — единый билдер условий для get_multi и get_position
- _apply_order — единый ORDER BY с tiebreaker model.id.asc()
- _before_predicate — предикат «строка строго раньше целевой», зеркалит _apply_order
- get_position — серверная позиция записи (GET /{item_type_id}/position)
- filter_updated_from/to — сравнение datetime напрямую (не func.date)
"""
import uuid
from datetime import datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import ColumnElement, and_, case, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased
from sqlalchemy.orm.attributes import InstrumentedAttribute

from app.core.access.schemas import AccessResult, DocumentAccessView, UserProtocol
from app.core.access.service import AccessService
from app.core.crud.base import CRUDBase
from app.core.doctypes.document_base import EDITING_LOCK_TIMEOUT_MINUTES
from app.core.schemas import SortOrder
from app.core.sections.models import SectionModel, SectionType
from app.core.users.models import UserModel
from app.modules.sales.item_types.exceptions import (
    SalesItemTypeEditingLockedError,
    SalesItemTypeNotFoundError,
    SalesItemTypePermissionError,
    SalesItemTypeVersionConflictError,
    SectionNotInTenantError,
)
from app.modules.sales.item_types.models import SalesItemTypeModel
from app.modules.sales.item_types.schemas import (
    SalesItemTypeCreateSchema,
    SalesItemTypeSortField,
    SalesItemTypeUpdateSchema,
)


def _access_view(row: SalesItemTypeModel) -> DocumentAccessView:
    """Явный маппинг типа номенклатуры в контракт resolve_access (без cast)."""
    return DocumentAccessView(
        id=row.id,
        tenant_id=row.tenant_id,
        section_id=row.section_id,
        author_id=row.author_id,
        or_tags=row.or_tags,
        and_tags=row.and_tags,
        doctype=row.__tablename__,
    )


class CRUDSalesItemType(
    CRUDBase[
        SalesItemTypeModel, SalesItemTypeCreateSchema, SalesItemTypeUpdateSchema
    ]
):
    """CRUD типов номенклатуры с блокировками и контролем доступа."""

    # ==================================================================
    # ✅ РЕВИЗИЯ №18: ЕДИНЫЙ БИЛДЕР УСЛОВИЙ (гайд п.32)
    # ==================================================================

    def _list_conditions(
        self,
        *,
        access_filter: ColumnElement[bool],
        section_alias: Any,
        user_alias: Any,
        search: str | None = None,
        filter_name: str | None = None,
        filter_item_class: str | None = None,
        filter_vat_rate: Decimal | None = None,
        filter_doc_number: str | None = None,
        filter_doc_status: str | None = None,
        filter_author_id: uuid.UUID | None = None,
        filter_section_id: uuid.UUID | None = None,
        filter_updated_from: datetime | None = None,
        filter_updated_to: datetime | None = None,
        filter_updated_at: datetime | None = None,
    ) -> list[ColumnElement[bool]]:
        """Единый билдер условий для get_multi и get_position (ревизия №18)."""
        model = self.model
        conditions: list[ColumnElement[bool]] = [
            model.deleted_at.is_(None),
            access_filter,
        ]

        if search:
            pattern: str = f"%{search}%"
            conditions.append(
                or_(
                    model.name.ilike(pattern),
                    model.description.ilike(pattern),
                    model.doc_number.ilike(pattern),
                )
            )
        if filter_name:
            conditions.append(model.name.ilike(f"%{filter_name}%"))
        if filter_item_class:
            conditions.append(model.item_class == filter_item_class)
        if filter_vat_rate is not None:
            conditions.append(model.vat_rate == filter_vat_rate)
        if filter_doc_number:
            conditions.append(model.doc_number.ilike(f"%{filter_doc_number}%"))
        if filter_doc_status:
            conditions.append(model.doc_status == filter_doc_status)
        if filter_author_id:
            conditions.append(model.author_id == filter_author_id)
        if filter_section_id:
            conditions.append(SectionModel.id == filter_section_id)

        # ✅ filter_updated_from/to — сравнение datetime напрямую (не func.date)
        if filter_updated_from is not None:
            conditions.append(model.updated_at >= filter_updated_from)
        if filter_updated_to is not None:
            conditions.append(model.updated_at <= filter_updated_to)

        if filter_updated_at is not None:
            day_start = datetime.combine(
                filter_updated_at.date(), time.min, tzinfo=timezone.utc
            )
            day_end = day_start + timedelta(days=1)
            conditions.append(
                and_(
                    model.updated_at >= day_start,
                    model.updated_at < day_end,
                )
            )

        return conditions

    def _needs_section_join(
        self,
        *,
        sort_by: SalesItemTypeSortField | None,
        filter_section_id: uuid.UUID | None,
    ) -> bool:
        return (
            filter_section_id is not None
            or sort_by == SalesItemTypeSortField.section_name
        )

    def _needs_user_join(
        self,
        *,
        sort_by: SalesItemTypeSortField | None,
        filter_author_id: uuid.UUID | None,
    ) -> bool:
        return (
            filter_author_id is not None
            or sort_by == SalesItemTypeSortField.author_name
        )

    # ==================================================================
    # ЕДИНЫЙ ORDER BY с tiebreaker (ревизия №18)
    # ==================================================================

    def _apply_order(
        self,
        stmt: Any,
        *,
        sort_by: SalesItemTypeSortField | None,
        sort_order: SortOrder,
        section_alias: Any,
        user_alias: Any,
    ) -> Any:
        model = self.model
        ascending: bool = sort_order == SortOrder.ASC

        if sort_by == SalesItemTypeSortField.item_name:
            stmt = stmt.order_by(
                model.name.asc() if ascending else model.name.desc()
            )
        elif sort_by == SalesItemTypeSortField.item_class:
            stmt = stmt.order_by(
                model.item_class.asc() if ascending else model.item_class.desc()
            )
        elif sort_by == SalesItemTypeSortField.vat_rate:
            stmt = stmt.order_by(
                model.vat_rate.asc() if ascending else model.vat_rate.desc()
            )
        elif sort_by == SalesItemTypeSortField.doc_number:
            stmt = stmt.order_by(
                model.doc_number.asc() if ascending else model.doc_number.desc()
            )
        elif sort_by == SalesItemTypeSortField.updated_at:
            stmt = stmt.order_by(
                model.updated_at.asc() if ascending else model.updated_at.desc()
            )
        elif sort_by == SalesItemTypeSortField.section_name:
            stmt = stmt.order_by(
                section_alias.name.asc()
                if ascending
                else section_alias.name.desc()
            )
        elif sort_by == SalesItemTypeSortField.author_name:
            stmt = stmt.order_by(
                user_alias.name.asc() if ascending else user_alias.name.desc()
            )
        elif sort_by == SalesItemTypeSortField.doc_status:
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
        else:
            stmt = stmt.order_by(model.created_at.desc())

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
    # СПИСОК: доступ + поиск + фильтры + сортировка на уровне SQL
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
        sort_by: SalesItemTypeSortField | None = None,
        sort_order: SortOrder = SortOrder.ASC,
        filter_name: str | None = None,
        filter_item_class: str | None = None,
        filter_vat_rate: Decimal | None = None,
        filter_doc_number: str | None = None,
        filter_doc_status: str | None = None,
        filter_author_id: uuid.UUID | None = None,
        filter_section_id: uuid.UUID | None = None,
        filter_updated_from: datetime | None = None,
        filter_updated_to: datetime | None = None,
        filter_updated_at: datetime | None = None,
    ) -> tuple[list[SalesItemTypeModel], int]:
        model = self.model

        access_service = AccessService(db)
        access_filter = await access_service.build_access_filter(user, model)
        if access_filter is None:
            return [], 0

        section_alias = aliased(SectionModel)
        user_alias = aliased(UserModel)

        conditions = self._list_conditions(
            access_filter=access_filter,
            section_alias=section_alias,
            user_alias=user_alias,
            search=search,
            filter_name=filter_name,
            filter_item_class=filter_item_class,
            filter_vat_rate=filter_vat_rate,
            filter_doc_number=filter_doc_number,
            filter_doc_status=filter_doc_status,
            filter_author_id=filter_author_id,
            filter_section_id=filter_section_id,
            filter_updated_from=filter_updated_from,
            filter_updated_to=filter_updated_to,
            filter_updated_at=filter_updated_at,
        )

        stmt = select(model).where(*conditions)
        count_stmt = select(func.count()).select_from(model).where(*conditions)

        need_section_join: bool = self._needs_section_join(
            sort_by=sort_by, filter_section_id=filter_section_id
        )
        need_user_join: bool = self._needs_user_join(
            sort_by=sort_by, filter_author_id=filter_author_id
        )

        if need_section_join:
            stmt = stmt.outerjoin(
                section_alias, model.section_id == section_alias.id
            )
            count_stmt = count_stmt.outerjoin(
                section_alias, model.section_id == section_alias.id
            )
        if need_user_join:
            stmt = stmt.outerjoin(user_alias, model.author_id == user_alias.id)
            count_stmt = count_stmt.outerjoin(
                user_alias, model.author_id == user_alias.id
            )

        total: int = (await db.execute(count_stmt)).scalar_one() or 0

        stmt = self._apply_order(
            stmt,
            sort_by=sort_by,
            sort_order=sort_order,
            section_alias=section_alias,
            user_alias=user_alias,
        )
        stmt = stmt.offset(skip).limit(limit)

        items: list[SalesItemTypeModel] = list(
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
        item_type_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
        search: str | None = None,
        sort_by: SalesItemTypeSortField | None = None,
        sort_order: SortOrder = SortOrder.ASC,
        filter_name: str | None = None,
        filter_item_class: str | None = None,
        filter_vat_rate: Decimal | None = None,
        filter_doc_number: str | None = None,
        filter_doc_status: str | None = None,
        filter_author_id: uuid.UUID | None = None,
        filter_section_id: uuid.UUID | None = None,
        filter_updated_from: datetime | None = None,
        filter_updated_to: datetime | None = None,
        filter_updated_at: datetime | None = None,
    ) -> tuple[int | None, int]:
        """0-based позиция записи в том же наборе, что и get_multi.

        None — запись видима, но не попадает под активные фильтры/поиск.
        SalesItemTypeNotFoundError — запись не найдена или не видна (RLS §2.3).
        """
        model = self.model
        access_service = AccessService(db)
        access_filter = await access_service.build_access_filter(user, model)
        if access_filter is None:
            raise SalesItemTypeNotFoundError("Тип номенклатуры не найден")

        # Видимость цели — как в списке (base_where + access_filter), без фильтров колонок.
        target = (
            await db.execute(
                select(model).where(
                    model.id == item_type_id,
                    model.deleted_at.is_(None),
                    access_filter,
                )
            )
        ).scalar_one_or_none()
        if target is None:
            raise SalesItemTypeNotFoundError("Тип номенклатуры не найден")

        section_alias = aliased(SectionModel)
        user_alias = aliased(UserModel)

        conditions = self._list_conditions(
            access_filter=access_filter,
            section_alias=section_alias,
            user_alias=user_alias,
            search=search,
            filter_name=filter_name,
            filter_item_class=filter_item_class,
            filter_vat_rate=filter_vat_rate,
            filter_doc_number=filter_doc_number,
            filter_doc_status=filter_doc_status,
            filter_author_id=filter_author_id,
            filter_section_id=filter_section_id,
            filter_updated_from=filter_updated_from,
            filter_updated_to=filter_updated_to,
            filter_updated_at=filter_updated_at,
        )

        need_section_join: bool = self._needs_section_join(
            sort_by=sort_by, filter_section_id=filter_section_id
        )
        need_user_join: bool = self._needs_user_join(
            sort_by=sort_by, filter_author_id=filter_author_id
        )
        join_for_sort_section: bool = (
            sort_by == SalesItemTypeSortField.section_name
        )
        join_for_sort_user: bool = (
            sort_by == SalesItemTypeSortField.author_name
        )

        total_stmt = select(func.count()).select_from(model).where(*conditions)
        if need_section_join:
            total_stmt = total_stmt.outerjoin(
                section_alias, model.section_id == section_alias.id
            )
        if need_user_join:
            total_stmt = total_stmt.outerjoin(
                user_alias, model.author_id == user_alias.id
            )
        total: int = (await db.execute(total_stmt)).scalar_one() or 0

        # Проверка: запись входит в отфильтрованный набор?
        in_set_stmt = select(model.id).where(
            model.id == item_type_id, *conditions
        )
        if need_section_join:
            in_set_stmt = in_set_stmt.outerjoin(
                section_alias, model.section_id == section_alias.id
            )
        if need_user_join:
            in_set_stmt = in_set_stmt.outerjoin(
                user_alias, model.author_id == user_alias.id
            )
        if (await db.execute(in_set_stmt)).first() is None:
            return None, total

        descending: bool = sort_order == SortOrder.DESC
        before: ColumnElement[bool]
        if sort_by == SalesItemTypeSortField.item_name:
            before = self._before_predicate(
                model.name,
                target.name,
                desc=descending,
                target_id=item_type_id,
            )
        elif sort_by == SalesItemTypeSortField.item_class:
            before = self._before_predicate(
                model.item_class,
                target.item_class,
                desc=descending,
                target_id=item_type_id,
            )
        elif sort_by == SalesItemTypeSortField.vat_rate:
            before = self._before_predicate(
                model.vat_rate,
                target.vat_rate,
                desc=descending,
                target_id=item_type_id,
            )
        elif sort_by == SalesItemTypeSortField.doc_number:
            before = self._before_predicate(
                model.doc_number,
                target.doc_number,
                desc=descending,
                target_id=item_type_id,
            )
        elif sort_by == SalesItemTypeSortField.updated_at:
            before = self._before_predicate(
                model.updated_at,
                target.updated_at,
                desc=descending,
                target_id=item_type_id,
            )
        elif sort_by == SalesItemTypeSortField.section_name:
            # ✅ Отдельный SELECT вместо target.section.name — устраняет
            # MissingGreenlet (lazy-load relationship в async).
            section_name: str | None = (
                await db.execute(
                    select(SectionModel.name).where(
                        SectionModel.id == target.section_id
                    )
                )
            ).scalar_one_or_none()
            before = self._before_predicate(
                section_alias.name,
                section_name,
                desc=descending,
                target_id=item_type_id,
            )
        elif sort_by == SalesItemTypeSortField.author_name:
            author_name: str | None = (
                await db.execute(
                    select(UserModel.name).where(UserModel.id == target.author_id)
                )
            ).scalar_one_or_none()
            before = self._before_predicate(
                user_alias.name,
                author_name,
                desc=descending,
                target_id=item_type_id,
            )
        elif sort_by == SalesItemTypeSortField.doc_status:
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
                target_id=item_type_id,
            )
        else:
            before = self._before_predicate(
                model.created_at,
                target.created_at,
                desc=True,
                target_id=item_type_id,
            )

        position_stmt = (
            select(func.count()).select_from(model).where(*conditions, before)
        )
        if need_section_join or join_for_sort_section:
            position_stmt = position_stmt.outerjoin(
                section_alias, model.section_id == section_alias.id
            )
        if need_user_join or join_for_sort_user:
            position_stmt = position_stmt.outerjoin(
                user_alias, model.author_id == user_alias.id
            )
        position: int = (await db.execute(position_stmt)).scalar_one() or 0
        return position, total

    # ==================================================================
    # ОДНА ЗАПИСЬ (ТЗ §2.3)
    # ==================================================================
    async def get_for_user(
        self,
        db: AsyncSession,
        *,
        item_type_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> SalesItemTypeModel | None:
        model = self.model
        stmt = select(model).where(
            model.id == item_type_id, model.deleted_at.is_(None)
        )
        if not is_superadmin:
            stmt = stmt.where(
                or_(
                    model.tenant_id == tenant_id,
                    model.section_id.in_(
                        select(SectionModel.id).where(
                            SectionModel.section_type == SectionType.PLATFORM
                        )
                    ),
                )
            )
        row = (await db.execute(stmt)).scalar_one_or_none()
        if row is None:
            return None
        access_service = AccessService(db)
        access: AccessResult = await access_service.resolve_access(
            user, _access_view(row)
        )
        if not access.visible:
            return None
        return row

    # ==================================================================
    # СОЗДАНИЕ (ТЗ §5: уровень ≥ 2)
    # ==================================================================
    async def create_for_user(
        self,
        db: AsyncSession,
        *,
        obj_in: SalesItemTypeCreateSchema,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> SalesItemTypeModel:
        model = self.model
        section_stmt = select(SectionModel).where(
            SectionModel.id == obj_in.section_id
        )
        section = (await db.execute(section_stmt)).scalar_one_or_none()
        if section is None:
            raise SectionNotInTenantError("Раздел не найден")
        if section.section_type == SectionType.PLATFORM and not is_superadmin:
            raise SalesItemTypePermissionError(
                "Создание документов в разделе «Общий» доступно только Суперадмину"
            )
        if (
            section.tenant_id is not None
            and section.tenant_id != tenant_id
            and not is_superadmin
        ):
            raise SectionNotInTenantError("Раздел недоступен в этой организации")

        row = model(
            tenant_id=tenant_id,
            section_id=obj_in.section_id,
            author_id=user.id,
            or_tags=obj_in.or_tags,
            and_tags=obj_in.and_tags,
            doc_status=obj_in.doc_status,
            doc_number=obj_in.doc_number,
            doc_date=obj_in.doc_date,
            created_by_user_id=user.id,
            updated_by_user_id=user.id,
            name=obj_in.name,
            description=obj_in.description,
            item_class=obj_in.item_class,
            serial_tracking=obj_in.serial_tracking,
            expiration_tracking=obj_in.expiration_tracking,
            vat_rate=obj_in.vat_rate,
            base_uom=obj_in.base_uom,
            price_group=obj_in.price_group,
            supply_type=obj_in.supply_type,
            has_variants=obj_in.has_variants,
        )
        access_service = AccessService(db)
        access: AccessResult = await access_service.resolve_access(
            user, _access_view(row)
        )
        if access.level < 2:
            raise SalesItemTypePermissionError(
                "Нет права на создание типа номенклатуры"
            )
        db.add(row)
        await db.flush()
        await db.refresh(row)
        return row

    # ==================================================================
    # БЛОКИРОВКИ (Правило №40, части 3–4)
    # ==================================================================
    async def acquire_editing_lock(
        self,
        db: AsyncSession,
        *,
        item_type_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> SalesItemTypeModel:
        model = self.model
        row = await self.get_for_user(
            db,
            item_type_id=item_type_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if row is None:
            raise SalesItemTypeNotFoundError("Тип номенклатуры не найден")
        access_service = AccessService(db)
        access: AccessResult = await access_service.resolve_access(
            user, _access_view(row)
        )
        if access.level < 2:
            raise SalesItemTypePermissionError(
                "Недостаточно прав для редактирования типа номенклатуры"
            )
        now = datetime.now(timezone.utc)
        cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES)
        # ✅ Правило №40, часть 3.2: РОВНО ДВА условия для захвата
        conditions: list[ColumnElement[bool]] = [
            model.id == item_type_id,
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
            raise SalesItemTypeEditingLockedError(
                "Тип номенклатуры уже редактируется"
            )
        row = await self.get_for_user(
            db,
            item_type_id=item_type_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if row is None:
            raise SalesItemTypeNotFoundError("Тип номенклатуры не найден")
        await db.flush()
        await db.refresh(row)
        return row

    async def release_editing_lock(
        self,
        db: AsyncSession,
        *,
        item_type_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> SalesItemTypeModel:
        row = await self.get_for_user(
            db,
            item_type_id=item_type_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if row is None:
            raise SalesItemTypeNotFoundError("Тип номенклатуры не найден")
        if (
            not is_superadmin
            and row.editing_by_user_id is not None
            and row.editing_by_user_id != user_id
        ):
            raise SalesItemTypeEditingLockedError(
                "Блокировка принадлежит другому пользователю"
            )
        row.editing_by_user_id = None
        row.editing_since = None
        await db.flush()
        await db.refresh(row)
        return row

    # ==================================================================
    # СОХРАНЕНИЕ С ВЕРСИЕЙ (Правило №40, часть 5)
    # ==================================================================
    async def save_with_version(
        self,
        db: AsyncSession,
        *,
        item_type_id: uuid.UUID,
        obj_in: SalesItemTypeUpdateSchema,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> SalesItemTypeModel:
        model = self.model
        row = await self.get_for_user(
            db,
            item_type_id=item_type_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if row is None:
            raise SalesItemTypeNotFoundError("Тип номенклатуры не найден")
        access_service = AccessService(db)
        access: AccessResult = await access_service.resolve_access(
            user, _access_view(row)
        )
        if access.level < 2:
            raise SalesItemTypeNotFoundError("Тип номенклатуры не найден")
        # ✅ Правило №40, часть 5.2: ЖЁСТКАЯ проверка пессимистической блокировки
        if (
            row.editing_by_user_id is not None
            and row.editing_by_user_id != user_id
            and not is_superadmin
        ):
            now = datetime.now(timezone.utc)
            cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES)
            if row.editing_since is None or row.editing_since > cutoff:
                raise SalesItemTypeEditingLockedError(
                    "Документ заблокирован другим пользователем для редактирования"
                )
        if obj_in.section_id is not None and obj_in.section_id != row.section_id:
            section_stmt = select(SectionModel).where(
                SectionModel.id == obj_in.section_id
            )
            section = (await db.execute(section_stmt)).scalar_one_or_none()
            if section is None or (
                section.tenant_id is not None
                and section.tenant_id != tenant_id
                and not is_superadmin
            ):
                raise SectionNotInTenantError("Раздел недоступен в этой организации")
            if section.section_type == SectionType.PLATFORM and not is_superadmin:
                raise SalesItemTypePermissionError(
                    "Перемещение документа в раздел «Общий» доступно только Суперадмину"
                )

        values: dict[str, Any] = obj_in.model_dump(exclude_unset=True, exclude={"version"})
        values["version"] = model.version + 1
        values["updated_at"] = func.now()
        values["updated_by_user_id"] = user_id
        values["editing_by_user_id"] = None
        values["editing_since"] = None

        conditions: list[ColumnElement[bool]] = [
            model.id == item_type_id,
            model.version == obj_in.version,
            model.deleted_at.is_(None),
        ]
        if not is_superadmin:
            conditions.append(model.tenant_id == tenant_id)
        stmt = (
            update(model).where(*conditions).values(**values).returning(model.id)
        )
        updated_id = (await db.execute(stmt)).scalar_one_or_none()
        if updated_id is None:
            raise SalesItemTypeVersionConflictError(
                "Тип номенклатуры изменён другим пользователем. Обновите данные."
            )
        await db.flush()
        await db.refresh(row)
        return row

    # ==================================================================
    # МЯГКОЕ УДАЛЕНИЕ (Правило №40, часть 6)
    # ==================================================================
    async def mark_deleted(
        self,
        db: AsyncSession,
        *,
        item_type_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> SalesItemTypeModel:
        row = await self.get_for_user(
            db,
            item_type_id=item_type_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if row is None:
            raise SalesItemTypeNotFoundError("Тип номенклатуры не найден")
        access_service = AccessService(db)
        access: AccessResult = await access_service.resolve_access(
            user, _access_view(row)
        )
        if not access.can_delete:
            raise SalesItemTypeNotFoundError("Тип номенклатуры не найден")
        # ✅ Правило №40, часть 6.1: проверка блокировки перед удалением
        if (
            row.editing_by_user_id is not None
            and row.editing_by_user_id != user_id
            and not is_superadmin
        ):
            now = datetime.now(timezone.utc)
            cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES)
            if row.editing_since is None or row.editing_since > cutoff:
                raise SalesItemTypeEditingLockedError(
                    "Документ заблокирован другим пользователем и не может быть удалён"
                )
        row.deleted_at = datetime.now(timezone.utc)
        row.deleted_by_user_id = user_id
        row.updated_by_user_id = user_id
        row.editing_by_user_id = None
        row.editing_since = None
        row.version = row.version + 1
        await db.flush()
        await db.refresh(row)
        return row


crud_sales_item_type = CRUDSalesItemType(SalesItemTypeModel)