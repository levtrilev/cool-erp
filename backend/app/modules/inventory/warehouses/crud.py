"""CRUD для складов с блокировками (Бэкенд Правило №40)
и контролем доступа (ТЗ RBAC/ABAC §8)."""
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.orm import aliased
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.core.schemas import SortOrder
from app.core.access.service import AccessService
from app.core.crud.base import CRUDBase
from app.core.doctypes.document_base import EDITING_LOCK_TIMEOUT_MINUTES
from app.modules.inventory.warehouses.models import InvWarehouseModel
from app.modules.inventory.warehouses.schemas import (
    InvWarehouseCreateSchema,
    InvWarehouseUpdateSchema,
    WarehouseSortField,
)
from app.core.access.schemas import AccessResult, DocumentAccessView, UserProtocol
from app.core.sections.models import SectionModel
from app.core.users.models import UserModel


def _access_view(warehouse: InvWarehouseModel) -> DocumentAccessView:
    """Явный маппинг склада в контракт resolve_access (без Protocol и cast)."""
    return DocumentAccessView(
        id=warehouse.id,
        tenant_id=warehouse.tenant_id,
        section_id=warehouse.section_id,
        author_id=warehouse.author_id,
        or_tags=warehouse.or_tags,
        and_tags=warehouse.and_tags,
        doctype=warehouse.__tablename__,
    )


class WarehouseNotFoundError(Exception):
    """Склад не найден или недоступен в текущей организации (404)."""


class WarehouseVersionConflictError(Exception):
    """Ожидаемая версия не совпадает с версией в БД (409)."""


class WarehouseEditingLockedError(Exception):
    """Склад редактируется другим пользователем (423)."""


class WarehousePermissionError(Exception):
    """Недостаточно прав для редактирования этого Склада (403)."""


class CRUDInvWarehouse(
    CRUDBase[InvWarehouseModel, InvWarehouseCreateSchema, InvWarehouseUpdateSchema]
):
    """CRUD для складов с блокировками и контролем доступа."""

    # ==================================================================
    # ЕДИНЫЙ БИЛДЕР УСЛОВИЙ (ревизия №18, п.32)
    # ==================================================================
    def _list_conditions(
        self,
        *,
        access_filter: ColumnElement[bool],
        search: str | None,
        filter_section_id: uuid.UUID | None,
        filter_updated_from: datetime | None,
        filter_updated_to: datetime | None,
        filter_author_id: uuid.UUID | None,
        filter_name: str | None,
        filter_description: str | None,
        filter_section_name: str | None,
        filter_author_name: str | None,
        user_alias: Any,
    ) -> list[ColumnElement[bool]]:
        """
        Единый билдер WHERE для `get_multi` и `get_position`.

        Возвращает список условий БЕЗ JOIN-ов. JOIN-ы (SectionModel/UserModel)
        добавляются вызывающим кодом по флагам need_sections_join/need_users_join
        (см. `_needs_joins`).
        """
        model = self.model
        conditions: list[ColumnElement[bool]] = [
            model.deleted_at.is_(None),
            access_filter,
        ]

        if filter_author_id is not None:
            conditions.append(model.author_id == filter_author_id)

        if search:
            pattern = f"%{search}%"
            conditions.append(
                or_(
                    model.name.ilike(pattern),
                    model.description.ilike(pattern),
                )
            )

        if filter_section_id is not None:
            conditions.append(SectionModel.id == filter_section_id)

        # ✅ Сравниваем datetime напрямую (фронт шлёт ISO UTC), не func.date
        if filter_updated_from is not None:
            conditions.append(model.updated_at >= filter_updated_from)

        if filter_updated_to is not None:
            conditions.append(model.updated_at <= filter_updated_to)

        if filter_name:
            conditions.append(model.name.ilike(f"%{filter_name}%"))

        if filter_description:
            conditions.append(model.description.ilike(f"%{filter_description}%"))

        if filter_section_name:
            conditions.append(SectionModel.name.ilike(f"%{filter_section_name}%"))

        if filter_author_name:
            conditions.append(user_alias.name.ilike(f"%{filter_author_name}%"))

        return conditions

    def _needs_joins(
        self,
        *,
        sort_by: WarehouseSortField | None,
        filter_section_id: uuid.UUID | None,
        filter_section_name: str | None,
        filter_author_name: str | None,
    ) -> tuple[bool, bool]:
        """Возвращает (need_sections_join, need_users_join)."""
        need_sections_join = (
            filter_section_id is not None
            or sort_by == WarehouseSortField.SECTION_NAME
            or filter_section_name is not None
        )
        need_users_join = (
            sort_by == WarehouseSortField.AUTHOR_NAME
            or filter_author_name is not None
        )
        return need_sections_join, need_users_join

    def _apply_order(
        self,
        stmt: Any,
        *,
        sort_by: WarehouseSortField | None,
        sort_order: SortOrder,
        user_alias: Any,
    ) -> Any:
        """
        Единый ORDER BY с tiebreaker `model.id.asc()` (п.32).

        NULL-семантика:
        - ASC  → NULLS LAST  (дефолт Postgres)
        - DESC → NULLS FIRST (дефолт Postgres, синхронно с `_before_predicate`)
        """
        model = self.model
        ascending = sort_order == SortOrder.ASC

        if sort_by == WarehouseSortField.NAME:
            col = model.name
            order = col.asc() if ascending else col.desc()
        elif sort_by == WarehouseSortField.DESCRIPTION:
            col = model.description
            order = (
                col.asc().nullslast()
                if ascending
                else col.desc().nullsfirst()
            )
        elif sort_by == WarehouseSortField.SECTION_NAME:
            col = SectionModel.name
            order = col.asc() if ascending else col.desc()
        elif sort_by == WarehouseSortField.AUTHOR_NAME:
            col = user_alias.name
            order = col.asc() if ascending else col.desc()
        elif sort_by == WarehouseSortField.UPDATED_AT:
            col = model.updated_at
            order = (
                col.asc().nullslast()
                if ascending
                else col.desc().nullsfirst()
            )
        else:
            # Дефолт — по name, ASC
            order = model.name.asc()

        # ✅ Tiebreaker обязателен (п.32)
        return stmt.order_by(order, model.id.asc())

    def _before_predicate(
        self,
        column: Any,
        value: Any,
        *,
        desc: bool,
        target_id: uuid.UUID,
    ) -> ColumnElement[bool]:
        """
        Предикат «строка строго раньше целевой», зеркалит `_apply_order`.

        - DESC: NULLS FIRST → NULL-строки идут первыми.
        - ASC:  NULLS LAST  → NULL-строки идут последними.
        """
        model = self.model
        if desc:
            if value is None:
                return and_(column.is_(None), model.id < target_id)
            return or_(
                column.is_(None),
                column > value,
                and_(column == value, model.id < target_id),
            )
        # ASC
        if value is None:
            return or_(
                column.is_not(None),
                and_(column.is_(None), model.id < target_id),
            )
        return or_(column < value, and_(column == value, model.id < target_id))

    # ==================================================================
    # СПИСОК (ТЗ §2.6 — RLS-семантика: скрытые записи не возвращаются)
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
        sort_by: WarehouseSortField | None = None,
        sort_order: SortOrder = SortOrder.ASC,
        filter_section_id: uuid.UUID | None = None,
        filter_updated_from: datetime | None = None,
        filter_updated_to: datetime | None = None,
        filter_author_id: uuid.UUID | None = None,
        filter_name: str | None = None,
        filter_description: str | None = None,
        filter_section_name: str | None = None,
        filter_author_name: str | None = None,
    ) -> tuple[list[InvWarehouseModel], int]:
        """Список складов с контролем доступа, фильтрами и сортировкой."""
        model = self.model

        access_service = AccessService(db)
        access_filter = await access_service.build_access_filter(user, model)
        if access_filter is None:
            return [], 0

        need_sections_join, need_users_join = self._needs_joins(
            sort_by=sort_by,
            filter_section_id=filter_section_id,
            filter_section_name=filter_section_name,
            filter_author_name=filter_author_name,
        )

        user_alias = aliased(UserModel)

        stmt = select(model)
        count_stmt = select(func.count()).select_from(model)

        if need_sections_join:
            stmt = stmt.join(SectionModel, model.section_id == SectionModel.id)
            count_stmt = count_stmt.join(
                SectionModel, model.section_id == SectionModel.id
            )
        if need_users_join:
            stmt = stmt.join(user_alias, model.author_id == user_alias.id)
            count_stmt = count_stmt.join(
                user_alias, model.author_id == user_alias.id
            )

        conditions = self._list_conditions(
            access_filter=access_filter,
            search=search,
            filter_section_id=filter_section_id,
            filter_updated_from=filter_updated_from,
            filter_updated_to=filter_updated_to,
            filter_author_id=filter_author_id,
            filter_name=filter_name,
            filter_description=filter_description,
            filter_section_name=filter_section_name,
            filter_author_name=filter_author_name,
            user_alias=user_alias,
        )
        stmt = stmt.where(*conditions)
        count_stmt = count_stmt.where(*conditions)

        total = (await db.execute(count_stmt)).scalar() or 0

        stmt = self._apply_order(
            stmt,
            sort_by=sort_by,
            sort_order=sort_order,
            user_alias=user_alias,
        )
        stmt = stmt.offset(skip).limit(limit)
        items = list((await db.execute(stmt)).scalars().all())
        return items, total

    # ==================================================================
    # ПОЗИЦИЯ ЗАПИСИ (ревизия №18, п.32)
    # ==================================================================
    async def get_position(
        self,
        db: AsyncSession,
        *,
        warehouse_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
        search: str | None = None,
        sort_by: WarehouseSortField | None = None,
        sort_order: SortOrder = SortOrder.ASC,
        filter_section_id: uuid.UUID | None = None,
        filter_updated_from: datetime | None = None,
        filter_updated_to: datetime | None = None,
        filter_author_id: uuid.UUID | None = None,
        filter_name: str | None = None,
        filter_description: str | None = None,
        filter_section_name: str | None = None,
        filter_author_name: str | None = None,
    ) -> tuple[int | None, int]:
        """
        Позиция записи в том же наборе, что и список (ревизия №18).

        Возвращает (position, total):
        - position = 0-based индекс; None — запись видима, но вне фильтров.
        - total = размер отфильтрованного набора.
        """
        model = self.model

        access_service = AccessService(db)
        access_filter = await access_service.build_access_filter(user, model)
        if access_filter is None:
            return None, 0

        # 1. target — видимость цели (404 если нет)
        target = await self.get_for_user(
            db,
            warehouse_id=warehouse_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if target is None:
            raise WarehouseNotFoundError("Склад не найден")

        # 2. conditions — единый билдер
        need_sections_join, need_users_join = self._needs_joins(
            sort_by=sort_by,
            filter_section_id=filter_section_id,
            filter_section_name=filter_section_name,
            filter_author_name=filter_author_name,
        )
        user_alias = aliased(UserModel)

        conditions = self._list_conditions(
            access_filter=access_filter,
            search=search,
            filter_section_id=filter_section_id,
            filter_updated_from=filter_updated_from,
            filter_updated_to=filter_updated_to,
            filter_author_id=filter_author_id,
            filter_name=filter_name,
            filter_description=filter_description,
            filter_section_name=filter_section_name,
            filter_author_name=filter_author_name,
            user_alias=user_alias,
        )

        # 3. total — COUNT по conditions (+ JOIN, если нужен)
        count_stmt = select(func.count()).select_from(model)
        if need_sections_join:
            count_stmt = count_stmt.join(
                SectionModel, model.section_id == SectionModel.id
            )
        if need_users_join:
            count_stmt = count_stmt.join(
                user_alias, model.author_id == user_alias.id
            )
        count_stmt = count_stmt.where(*conditions)
        total = (await db.execute(count_stmt)).scalar() or 0

        # 4. вхождение цели в отфильтрованный набор
        in_set_stmt = select(model.id)
        if need_sections_join:
            in_set_stmt = in_set_stmt.join(
                SectionModel, model.section_id == SectionModel.id
            )
        if need_users_join:
            in_set_stmt = in_set_stmt.join(
                user_alias, model.author_id == user_alias.id
            )
        in_set_stmt = in_set_stmt.where(*conditions, model.id == warehouse_id)
        in_set = (await db.execute(in_set_stmt)).scalar_one_or_none()
        if in_set is None:
            return None, total

        # 5. before — предикат «строка строго раньше целевой»
        #    + отдельный select для section_name/author_name (не lazy-load,
        #    иначе MissingGreenlet в async — п.32).
        desc = sort_order == SortOrder.DESC

        if sort_by == WarehouseSortField.SECTION_NAME:
            # Отдельный select (не target.section.name)
            section_name = (
                await db.execute(
                    select(SectionModel.name).where(
                        SectionModel.id == target.section_id
                    )
                )
            ).scalar_one_or_none()
            before = self._before_predicate(
                SectionModel.name, section_name, desc=desc, target_id=warehouse_id
            )
            before_stmt = select(func.count()).select_from(model).join(
                SectionModel, model.section_id == SectionModel.id
            )
        elif sort_by == WarehouseSortField.AUTHOR_NAME:
            # Отдельный select (не target.author.name)
            author_name = (
                await db.execute(
                    select(UserModel.name).where(
                        UserModel.id == target.author_id
                    )
                )
            ).scalar_one_or_none()
            before = self._before_predicate(
                user_alias.name, author_name, desc=desc, target_id=warehouse_id
            )
            before_stmt = select(func.count()).select_from(model).join(
                user_alias, model.author_id == user_alias.id
            )
        elif sort_by == WarehouseSortField.DESCRIPTION:
            before = self._before_predicate(
                model.description, target.description, desc=desc, target_id=warehouse_id
            )
            before_stmt = select(func.count()).select_from(model)
        elif sort_by == WarehouseSortField.UPDATED_AT:
            before = self._before_predicate(
                model.updated_at, target.updated_at, desc=desc, target_id=warehouse_id
            )
            before_stmt = select(func.count()).select_from(model)
        else:
            # NAME или дефолт
            before = self._before_predicate(
                model.name, target.name, desc=desc, target_id=warehouse_id
            )
            before_stmt = select(func.count()).select_from(model)

        # 6. position — COUNT по conditions + before (+ JOIN, если нужен)
        if need_sections_join and sort_by != WarehouseSortField.SECTION_NAME:
            before_stmt = before_stmt.join(
                SectionModel, model.section_id == SectionModel.id
            )
        if need_users_join and sort_by != WarehouseSortField.AUTHOR_NAME:
            before_stmt = before_stmt.join(
                user_alias, model.author_id == user_alias.id
            )
        before_stmt = before_stmt.where(*conditions, before)
        position = (await db.execute(before_stmt)).scalar() or 0

        return position, total

    # ==================================================================
    # ОДНОЧНАЯ ЗАПИСЬ (ТЗ §2.3 — нет права на чтение ⇒ 404)
    # ==================================================================
    async def get_for_user(
        self,
        db: AsyncSession,
        *,
        warehouse_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> InvWarehouseModel | None:
        """Получение склада с контролем доступа."""
        model = self.model
        stmt = select(model).where(
            model.id == warehouse_id,
            model.deleted_at.is_(None),
        )
        if not is_superadmin:
            stmt = stmt.where(model.tenant_id == tenant_id)

        warehouse = (await db.execute(stmt)).scalar_one_or_none()
        if warehouse is None:
            return None

        access_service = AccessService(db)
        # ✅ Правило №45: статический анализатор не сопоставляет
        # дескрипторы Mapped[... модели] с аннотациями значений протокола.
        # В рантайме совместимость гарантирована миксинами.
        access = await access_service.resolve_access(user, _access_view(warehouse))
        if not access.visible:
            return None
        return warehouse

    # ==================================================================
    # БЛОКИРОВКИ
    # ==================================================================
    async def acquire_editing_lock(
        self,
        db: AsyncSession,
        *,
        warehouse_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> InvWarehouseModel:
        """Атомарный захват блокировки."""
        model = self.model

        warehouse = await self.get_for_user(
            db,
            warehouse_id=warehouse_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if warehouse is None:
            raise WarehouseNotFoundError("Склад не найден")

        access_service = AccessService(db)
        access: AccessResult = await access_service.resolve_access(
            user, _access_view(warehouse)
        )
        if access.level < 2:
            raise WarehousePermissionError(
                "Недостаточно прав для редактирования этого склада"
            )

        now = datetime.now(timezone.utc)
        cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES)

        conditions: list[ColumnElement[bool]] = [
            model.id == warehouse_id,
            model.deleted_at.is_(None),
            or_(
                model.editing_by_user_id.is_(None),
                model.editing_since < cutoff,
                model.editing_by_user_id == user_id,   # ✅ ТЫ САМ ДЕРЖИШЬ БЛОКИРОВКУ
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
            warehouse = await self.get_for_user(
                db,
                warehouse_id=warehouse_id,
                user=user,
                tenant_id=tenant_id,
                is_superadmin=is_superadmin,
            )
            if warehouse is None:
                raise WarehouseNotFoundError("Склад не найден")
            raise WarehouseEditingLockedError("Склад уже редактируется")

        warehouse = await self.get_for_user(
            db,
            warehouse_id=warehouse_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if warehouse is None:
            raise WarehouseNotFoundError("Склад не найден")

        await db.flush()
        await db.refresh(warehouse)
        return warehouse

    async def release_editing_lock(
        self,
        db: AsyncSession,
        *,
        warehouse_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> InvWarehouseModel:
        """Освобождение блокировки."""
        warehouse = await self.get_for_user(
            db,
            warehouse_id=warehouse_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if warehouse is None:
            raise WarehouseNotFoundError("Склад не найден")

        if (
            not is_superadmin
            and warehouse.editing_by_user_id is not None
            and warehouse.editing_by_user_id != user_id
        ):
            raise WarehouseEditingLockedError(
                "Блокировка принадлежит другому пользователю"
            )

        warehouse.editing_by_user_id = None
        warehouse.editing_since = None
        await db.flush()
        await db.refresh(warehouse)
        return warehouse

    # ==================================================================
    # СОХРАНЕНИЕ С ВЕРСИЕЙ
    # ==================================================================
    async def save_with_version(
        self,
        db: AsyncSession,
        *,
        warehouse_id: uuid.UUID,
        obj_in: InvWarehouseUpdateSchema,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> InvWarehouseModel:
        """Сохранение с проверкой версии и блокировки."""
        model = self.model

        warehouse = await self.get_for_user(
            db,
            warehouse_id=warehouse_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if warehouse is None:
            raise WarehouseNotFoundError("Склад не найден")

        access_service = AccessService(db)
        access = await access_service.resolve_access(user, _access_view(warehouse))
        if access.level < 2:
            raise WarehouseNotFoundError("Склад не найден")

        if (
            warehouse.editing_by_user_id is not None
            and warehouse.editing_by_user_id != user_id
            and not is_superadmin
        ):
            now = datetime.now(timezone.utc)
            cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES)
            if warehouse.editing_since is None or warehouse.editing_since > cutoff:
                raise WarehouseEditingLockedError(
                    "Склад заблокирован другим пользователем"
                )

        values: dict[str, Any] = obj_in.model_dump(
            exclude_unset=True, exclude={"version"}
        )
        values["version"] = model.version + 1
        values["updated_at"] = func.now()
        values["updated_by_user_id"] = user_id
        values["editing_by_user_id"] = None
        values["editing_since"] = None

        conditions: list[ColumnElement[bool]] = [
            model.id == warehouse_id,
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
            raise WarehouseVersionConflictError(
                "Склад изменён другим пользователем. Обновите данные."
            )

        await db.flush()
        await db.refresh(warehouse)
        return warehouse

    # ==================================================================
    # МЯГКОЕ УДАЛЕНИЕ
    # ==================================================================
    async def mark_deleted(
        self,
        db: AsyncSession,
        *,
        warehouse_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> InvWarehouseModel:
        """Мягкое удаление."""
        warehouse = await self.get_for_user(
            db,
            warehouse_id=warehouse_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if warehouse is None:
            raise WarehouseNotFoundError("Склад не найден")

        access_service = AccessService(db)
        access = await access_service.resolve_access(user, _access_view(warehouse))
        if not access.can_delete:
            raise WarehouseNotFoundError("Склад не найден")

        if (
            warehouse.editing_by_user_id is not None
            and warehouse.editing_by_user_id != user_id
            and not is_superadmin
        ):
            now = datetime.now(timezone.utc)
            cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES)
            if warehouse.editing_since is None or warehouse.editing_since > cutoff:
                raise WarehouseEditingLockedError(
                    "Склад заблокирован и не может быть удалён"
                )

        warehouse.deleted_at = datetime.now(timezone.utc)
        warehouse.deleted_by_user_id = user_id
        warehouse.updated_by_user_id = user_id
        warehouse.editing_by_user_id = None
        warehouse.editing_since = None
        warehouse.version = warehouse.version + 1
        await db.flush()
        await db.refresh(warehouse)
        return warehouse


crud_warehouse = CRUDInvWarehouse(InvWarehouseModel)