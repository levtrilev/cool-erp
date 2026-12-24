# backend/app/core/tenants/crud.py

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete, or_, func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.sql.elements import ColumnElement
from app.core.permissions.models import PermissionModel
from app.core.roles.models import RoleModel
from app.core.sections.models import SectionModel
from app.core.tenants.models import TenantModel
from app.core.users.models import UserModel
from typing import Optional
import uuid
from app.core.sections.crud import crud_section
# from app.core.sections.models import SectionType

class CRUDTenant:
    """CRUD операции для работы с организациями (Tenants)"""

    async def create(
        self, 
        db: AsyncSession, 
        name: str, 
        description: Optional[str] = None,
        active: bool = True
    ) -> TenantModel:
        """Создание новой организации"""
        new_tenant = TenantModel(name=name, active=active)
        if description is not None:
            new_tenant.description = description
        db.add(new_tenant)
        await db.flush()  # Flush, чтобы получить ID до коммита

        await db.refresh(new_tenant)

        # ✅ Автоматическое создание раздела «Общий для организации»
        # ТЗ §4.1: Общий для организации — создаётся автоматически
        # при создании Организации. Удаление запрещено.
        await crud_section.create_tenant_default(
            db,
            tenant_id=new_tenant.id,
            tenant_name=new_tenant.name,
        )

        # ✅ commit выполняется в роутере, не здесь

        return new_tenant

    async def get(self, db: AsyncSession, id: uuid.UUID) -> Optional[TenantModel]:
        """Получение организации по ID"""
        result = await db.execute(select(TenantModel).where(TenantModel.id == id))
        return result.scalar_one_or_none()

    async def get_by_name(self, db: AsyncSession, name: str) -> Optional[TenantModel]:
        """Получение организации по названию"""
        result = await db.execute(select(TenantModel).where(TenantModel.name == name))
        return result.scalar_one_or_none()

    async def get_multi(
        self, 
        db: AsyncSession,
        user_tenant_id: uuid.UUID, 
        skip: int = 0, 
        limit: int = 100,
        user_is_superadmin: bool = False, 
        search: Optional[str] = None,
        active_only: bool = False
    ) -> list[TenantModel]:
        """Получение списка организаций с пагинацией, поиском и фильтром по активности"""
        # (если пользователь является суперадмином, то он видит все tenants)
        if user_is_superadmin:
            query = select(TenantModel)
        else:
            query = select(TenantModel).where(TenantModel.id == user_tenant_id)
        
        # Фильтр по активности
        if active_only:
            query = query.where(TenantModel.active == True)
        
        # Поиск по имени и описанию
        if search:
            search_pattern = f"%{search}%"
            query = query.where(
                or_(
                    TenantModel.name.ilike(search_pattern),
                    TenantModel.description.ilike(search_pattern)
                )
            )
            
        query = query.offset(skip).limit(limit)
        result = await db.execute(query)
        
        # ✅ ЯВНАЯ ТИПИЗАЦИЯ для Pylance/Pyright
        items: list[TenantModel] = list(result.scalars().all())
        return items

    async def get_multi_paginated(
        self, 
        db: AsyncSession,
        user_tenant_id: uuid.UUID, 
        skip: int = 0, 
        limit: int = 100,
        user_is_superadmin: bool = False, 
        search: Optional[str] = None,
        active_only: bool = False
    ) -> tuple[list[TenantModel], int]:
        """
        Получение списка организаций с пагинацией, поиском, фильтром по активности и общим количеством.
        Возвращает кортеж: (список_объектов, общее_количество)
        """
                # (если пользователь является суперадмином, то он видит все tenants)
        if user_is_superadmin:
            query = select(TenantModel)
            count_query = select(func.count(TenantModel.id))
        else:
            query = select(TenantModel).where(TenantModel.id == user_tenant_id)
            count_query = select(func.count(TenantModel.id)).where(TenantModel.id == user_tenant_id)

        # Базовые фильтры
        filters: list[ColumnElement[bool]] = []
        
        if active_only:
            filters.append(TenantModel.active == True)

        if search:
            search_pattern = f"%{search}%"
            filters.append(
                or_(
                    TenantModel.name.ilike(search_pattern),
                    TenantModel.description.ilike(search_pattern)
                )
            )

        # Применяем фильтры
        if filters:
            query = query.where(*filters)
            count_query = count_query.where(*filters)
            
        # Получаем общее количество
        total_result = await db.execute(count_query)
        total = total_result.scalar_one()
        
        # Получаем сами записи
        query = query.offset(skip).limit(limit)
        result = await db.execute(query)
        
        # ✅ ЯВНАЯ ТИПИЗАЦИЯ для Pylance/Pyright
        items: list[TenantModel] = list(result.scalars().all())
        
        return items, total

    async def update(
        self, 
        db: AsyncSession, 
        db_obj: TenantModel, 
        name: Optional[str] = None, 
        description: Optional[str] = None,
        active: Optional[bool] = None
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
        """
        Удаление организации.
        Проверяет, нет ли связанных пользователей. Если есть - возвращает None и не удаляет.
        Инфраструктурные зависимости тенанта (permissions → roles → sections,
        порядок по FK) удаляются каскадно в той же транзакции. Связанные
        бизнес-записи (документы, реплики, события) остаются блокироваться FK —
        IntegrityError переводится в понятный ValueError.
        """
        # Сначала проверяем, есть ли пользователи в этой организации
        result = await db.execute(
            select(UserModel).where(UserModel.tenant_id == id).limit(1)
        )
        has_users = result.scalar_one_or_none()

        if has_users:
            # Если есть пользователи, не удаляем
            return None

        # Если пользователей нет, удаляем организацию
        result = await db.execute(
            select(TenantModel).where(TenantModel.id == id)
        )

        # ✅ ЯВНАЯ ТИПИЗАЦИЯ для Pylance/Pyright
        db_obj: Optional[TenantModel] = result.scalar_one_or_none()

        if db_obj:
            # Каскад инфраструктурных зависимостей (порядок по FK):
            # permissions ссылаются на roles, roles/sections — на tenant
            await db.execute(
                delete(PermissionModel).where(PermissionModel.tenant_id == id)
            )
            await db.execute(delete(RoleModel).where(RoleModel.tenant_id == id))
            await db.execute(
                delete(SectionModel).where(SectionModel.tenant_id == id)
            )

            try:
                await db.execute(delete(TenantModel).where(TenantModel.id == id))
                await db.flush()
            except IntegrityError as exc:
                raise ValueError(
                    "Невозможно удалить организацию: в ней остались связанные "
                    "записи (документы, реплики или события репликации)."
                ) from exc

        return db_obj


# Экземпляр для использования в роутерах
crud_tenant = CRUDTenant()