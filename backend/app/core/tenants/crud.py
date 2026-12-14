# backend/app/core/tenant/crud.py

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete, or_, func
from sqlalchemy.sql.elements import ColumnElement  # ✅ для типизации filters
from app.core.tenants.models import TenantModel
from app.core.users.models import UserModel
from app.core.tenants.schemas import TenantSortField, SortOrder
from typing import Optional
import uuid
from app.core.sections.crud import crud_section


class CRUDTenant:
    """CRUD операции для работы с организациями (Tenants)"""

    async def create(
        self,
        db: AsyncSession,
        name: str,
        description: Optional[str] = None,
        active: bool = True,
    ) -> TenantModel:
        """Создание новой организации"""
        new_tenant = TenantModel(name=name, active=active)
        if description is not None:
            new_tenant.description = description
        db.add(new_tenant)
        await db.flush()  # Flush, чтобы получить ID до коммита

        await db.refresh(new_tenant)

        # ✅ Автоматическое создание раздела «Общий для организации»
        await crud_section.create_tenant_default(
            db,
            tenant_id=new_tenant.id,
            tenant_name=new_tenant.name,
        )

        return new_tenant

    async def get(self, db: AsyncSession, id: uuid.UUID) -> Optional[TenantModel]:
        """Получение организации по ID"""
        result = await db.execute(select(TenantModel).where(TenantModel.id == id))
        return result.scalar_one_or_none()

    async def get_by_name(self, db: AsyncSession, name: str) -> Optional[TenantModel]:
        """Получение организации по названию"""
        result = await db.execute(select(TenantModel).where(TenantModel.name == name))
        return result.scalar_one_or_none()

    async def get_multi_paginated(
        self,
        db: AsyncSession,
        user_tenant_id: uuid.UUID,
        skip: int = 0,
        limit: int = 100,
        user_is_superadmin: bool = False,
        search: Optional[str] = None,
        is_active: Optional[bool] = None,
        sort_by: Optional[TenantSortField] = None,
        sort_order: SortOrder = SortOrder.asc,
    ) -> tuple[list[TenantModel], int]:
        """
        Получение списка организаций с пагинацией, поиском, фильтром и сортировкой.
        """
        if user_is_superadmin:
            query = select(TenantModel)
            count_query = select(func.count(TenantModel.id))
        else:
            query = select(TenantModel).where(TenantModel.id == user_tenant_id)
            count_query = select(func.count(TenantModel.id)).where(
                TenantModel.id == user_tenant_id
            )

        # ✅ Типизируем список SQLAlchemy-выражений — Pylance понимает append и where(*...)
        filters: list[ColumnElement[bool]] = []

        if is_active is not None:
            filters.append(TenantModel.active == is_active)

        if search:
            search_pattern = f"%{search}%"
            filters.append(
                or_(
                    TenantModel.name.ilike(search_pattern),
                    TenantModel.description.ilike(search_pattern),
                )
            )

        if filters:
            query = query.where(*filters)
            count_query = count_query.where(*filters)

        # ✅ Сортировка
        if sort_by:
            column = getattr(TenantModel, sort_by.value)
            query = query.order_by(
                column.desc() if sort_order == SortOrder.desc else column.asc()
            )
        else:
            query = query.order_by(TenantModel.name.asc())

        # Общее количество
        total_result = await db.execute(count_query)
        total = total_result.scalar_one()

        # Сами записи
        query = query.offset(skip).limit(limit)
        result = await db.execute(query)

        items: list[TenantModel] = list(result.scalars().all())
        return items, total

    async def update(
        self,
        db: AsyncSession,
        db_obj: TenantModel,
        name: Optional[str] = None,
        description: Optional[str] = None,
        active: Optional[bool] = None,
    ) -> TenantModel:
        """Обновление данных организации"""
        if name is not None:
            db_obj.name = name
        if description is not None:
            db_obj.description = description
        if active is not None:
            db_obj.active = active
        db.add(db_obj)
        await db.flush()
        return db_obj

    async def delete(self, db: AsyncSession, id: uuid.UUID) -> Optional[TenantModel]:
        """Удаление организации с проверкой наличия пользователей."""
        result = await db.execute(
            select(UserModel).where(UserModel.tenant_id == id).limit(1)
        )
        has_users = result.scalar_one_or_none()

        if has_users:
            return None

        result = await db.execute(select(TenantModel).where(TenantModel.id == id))
        db_obj: Optional[TenantModel] = result.scalar_one_or_none()

        if db_obj:
            await db.execute(delete(TenantModel).where(TenantModel.id == id))
            await db.flush()

        return db_obj


# Экземпляр для использования в роутерах
crud_tenant = CRUDTenant()