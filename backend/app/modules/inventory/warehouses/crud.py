"""CRUD для складов с блокировками (Бэкенд Правило №40)
и контролем доступа (ТЗ RBAC/ABAC §8)."""
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, cast as typing_cast

from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import aliased
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.core.schemas import SortOrder
from app.core.access.service import AccessService, DocumentProtocol
from app.core.crud.base import CRUDBase
from app.core.doctypes.document_base import EDITING_LOCK_TIMEOUT_MINUTES
from app.modules.inventory.warehouses.models import InvWarehouseModel
from app.modules.inventory.warehouses.schemas import (
    InvWarehouseCreateSchema,
    InvWarehouseUpdateSchema,
    WarehouseSortField,
)
from app.core.access.schemas import AccessResult, UserProtocol
from app.core.sections.models import SectionModel
from app.core.users.models import UserModel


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
        filter_updated_from: datetime  | None = None,
        filter_updated_to: datetime  | None = None,
        filter_author_id: uuid.UUID | None = None,
        filter_name: str | None = None,
        filter_description: str | None = None,
        filter_section_name: str | None = None,
        filter_author_name: str | None = None,
    ) -> tuple[list[InvWarehouseModel], int]:
        """Список складов с контролем доступа, фильтрами и сортировкой."""
        model = self.model
        base_where = model.deleted_at.is_(None)

        access_service = AccessService(db)
        access_filter = await access_service.build_access_filter(user, model)
        if access_filter is None:
            return [], 0

        stmt = select(model).where(base_where, access_filter)
        count_stmt = (
            select(func.count())
            .select_from(model)
            .where(base_where, access_filter)
        )

        # ✅ JOIN с sections (если фильтр/сортировка по разделу)
        need_sections_join = (
            filter_section_id is not None
            or sort_by == WarehouseSortField.SECTION_NAME
            or filter_section_name is not None
        )
        if need_sections_join:
            stmt = stmt.join(SectionModel, model.section_id == SectionModel.id)
            count_stmt = count_stmt.join(
                SectionModel, model.section_id == SectionModel.id
            )

        # ✅ JOIN с users (если фильтр/сортировка по автору)
        # ✅ Создаём user_alias заранее, чтобы не было "possibly unbound"
        user_alias = aliased(UserModel)
        need_users_join = (
            sort_by == WarehouseSortField.AUTHOR_NAME
            or filter_author_name is not None
        )
        if need_users_join:
            stmt = stmt.join(user_alias, model.author_id == user_alias.id)
            count_stmt = count_stmt.join(user_alias, model.author_id == user_alias.id)

        if filter_author_id is not None:
            cond = model.author_id == filter_author_id
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        if search:
            pattern = f"%{search}%"
            search_cond = or_(
                model.name.ilike(pattern),
                model.description.ilike(pattern),
            )
            stmt = stmt.where(search_cond)
            count_stmt = count_stmt.where(search_cond)

        # ✅ Фильтры по ID и датам
        if filter_section_id is not None:
            cond = SectionModel.id == filter_section_id
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        if filter_updated_from is not None:
            cond = func.date(model.updated_at) >= filter_updated_from
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        if filter_updated_to is not None:
            cond = func.date(model.updated_at) <= filter_updated_to
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        # ✅ Фильтры по колонкам (строка)
        if filter_name:
            cond = model.name.ilike(f"%{filter_name}%")
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        if filter_description:
            cond = model.description.ilike(f"%{filter_description}%")
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        if filter_section_name:
            cond = SectionModel.name.ilike(f"%{filter_section_name}%")
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        if filter_author_name:
            # ВАЖНО: если у тебя имя автора хранится в поле email, замени .name на .email
            cond = user_alias.name.ilike(f"%{filter_author_name}%")
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        total = (await db.execute(count_stmt)).scalar() or 0

        # ✅ Сортировка
        ascending = sort_order == SortOrder.ASC
        if sort_by == WarehouseSortField.NAME:
            stmt = stmt.order_by(
                model.name.asc() if ascending else model.name.desc()
            )
        elif sort_by == WarehouseSortField.DESCRIPTION:
            if ascending:
                stmt = stmt.order_by(model.description.asc().nullslast())
            else:
                stmt = stmt.order_by(model.description.desc().nullslast())
        elif sort_by == WarehouseSortField.SECTION_NAME:
            stmt = stmt.order_by(
                SectionModel.name.asc() if ascending else SectionModel.name.desc()
            )
        elif sort_by == WarehouseSortField.AUTHOR_NAME:
            stmt = stmt.order_by(
                user_alias.name.asc() if ascending else user_alias.name.desc()
            )
        elif sort_by == WarehouseSortField.UPDATED_AT:
            if ascending:
                stmt = stmt.order_by(model.updated_at.asc().nullslast())
            else:
                stmt = stmt.order_by(model.updated_at.desc().nullslast())
        else:
            stmt = stmt.order_by(model.name)

        stmt = stmt.offset(skip).limit(limit)
        items = list((await db.execute(stmt)).scalars().all())
        return items, total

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
        warehouse_doc: DocumentProtocol = typing_cast("DocumentProtocol", warehouse)
        access = await access_service.resolve_access(user, warehouse_doc)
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
        warehouse_doc: DocumentProtocol = typing_cast("DocumentProtocol", warehouse)
        access: AccessResult = await access_service.resolve_access(user, warehouse_doc)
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
        warehouse_doc: DocumentProtocol = typing_cast("DocumentProtocol", warehouse)
        access = await access_service.resolve_access(user, warehouse_doc)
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
        warehouse_doc: DocumentProtocol = typing_cast("DocumentProtocol", warehouse)
        access = await access_service.resolve_access(user, warehouse_doc)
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