# app/core/domains/crud.py
import uuid
from typing import Optional, Tuple, List

from sqlalchemy import select, func, asc, desc
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from fastapi import HTTPException

from app.core.domains.models import DomainModel
from app.core.domains.schemas import (
    DomainCreateSchema,
    DomainUpdateSchema,
    DomainSortField,
    DomainSortOrder,
)
from app.core.crud.base import CRUDBase


class CRUDDomain(CRUDBase[DomainModel, DomainCreateSchema, DomainUpdateSchema]):
    """
    CRUD для доменов.
    """

    async def create(
        self,
        db: AsyncSession,
        obj_in: DomainCreateSchema,
        user_id: Optional[uuid.UUID] = None,          # ✅ как в базовом
        tenant_id: Optional[uuid.UUID] = None,        # ✅ как в базовом
        user_is_superadmin: bool = False,
    ) -> DomainModel:
        """Создание домена с проверкой уникальности имени."""
        if not user_is_superadmin:
            raise HTTPException(status_code=403, detail="Только для суперадмина")

        stmt = select(self.model).where(self.model.name == obj_in.name)
        if (await db.execute(stmt)).scalar_one_or_none():
            raise HTTPException(
                status_code=400,
                detail=f"Домен '{obj_in.name}' уже существует"
            )

        db_obj = self.model(**obj_in.model_dump())
        db.add(db_obj)
        await db.commit()
        await db.refresh(db_obj)
        return db_obj

    async def update(
        self,
        db: AsyncSession,
        db_obj: DomainModel,
        obj_in: DomainUpdateSchema,
        user_id: Optional[uuid.UUID] = None,          # ✅ как в базовом
        tenant_id: Optional[uuid.UUID] = None,        # ✅ как в базовом
        user_is_superadmin: bool = False,
    ) -> DomainModel:
        """Обновление домена с проверкой уникальности имени."""
        if not user_is_superadmin:
            raise HTTPException(status_code=403, detail="Только для суперадмина")

        update_data = obj_in.model_dump(exclude_unset=True)
        if "name" in update_data and update_data["name"] != db_obj.name:
            stmt_check = select(self.model).where(
                self.model.name == update_data["name"]
            )
            if (await db.execute(stmt_check)).scalar_one_or_none():
                raise HTTPException(
                    status_code=400,
                    detail=f"Домен '{update_data['name']}' уже существует"
                )

        for key, value in update_data.items():
            setattr(db_obj, key, value)

        await db.commit()
        await db.refresh(db_obj)
        return db_obj

    async def remove(
        self,
        db: AsyncSession,
        id: uuid.UUID,
    ) -> Optional[DomainModel]:
        """Удаление домена с защитой от удаления, если есть doctypes."""
        db_obj = await self.get(db, id=id)
        if not db_obj:
            return None

        if len(db_obj.doctypes) > 0:
            raise HTTPException(
                status_code=400,
                detail=f"Невозможно удалить домен: в нём содержится {len(db_obj.doctypes)} "
                       f"типов документов. Сначала удалите или перенесите их."
            )

        await db.delete(db_obj)
        await db.commit()
        return db_obj

    # ✅ НОВЫЙ МЕТОД (не переопределение) — чтобы не ломать сигнатуру базового
    async def get_multi_paginated_filtered(
        self,
        db: AsyncSession,
        *,
        skip: int = 0,
        limit: int = 10,
        search: Optional[str] = None,
        search_field: str = "name",
        sort_by: Optional[DomainSortField] = None,
        sort_order: DomainSortOrder = DomainSortOrder.ASC,
        filter_is_active: Optional[bool] = None,
    ) -> Tuple[List[DomainModel], int]:
        """
        Получение списка доменов с фильтрацией и сортировкой.
        Вызывается из роутера вместо базового get_multi_paginated.
        """
        stmt = select(self.model).options(selectinload(self.model.doctypes))

        if filter_is_active is not None:
            stmt = stmt.where(self.model.is_active == filter_is_active)

        if search:
            stmt = stmt.where(getattr(self.model, search_field).ilike(f"%{search}%"))

        # Сортировка (кроме doctypes_count)
        if sort_by and sort_by != DomainSortField.DOCTYPES_COUNT:
            column = getattr(self.model, sort_by.value)
            if sort_order == DomainSortOrder.DESC:
                stmt = stmt.order_by(desc(column))
            else:
                stmt = stmt.order_by(asc(column))
        else:
            stmt = stmt.order_by(asc(self.model.name))

        count_stmt = select(func.count()).select_from(stmt.subquery())
        total = (await db.execute(count_stmt)).scalar_one()

        # Сортировка по doctypes_count — в памяти
        if sort_by == DomainSortField.DOCTYPES_COUNT:
            result = await db.execute(stmt)
            all_items = list(result.scalars().all())     # ✅ list, чтобы был .sort
            all_items.sort(
                key=lambda x: len(x.doctypes) if x.doctypes else 0,
                reverse=(sort_order == DomainSortOrder.DESC),
            )
            items = all_items[skip : skip + limit]
        else:
            stmt = stmt.offset(skip).limit(limit)
            result = await db.execute(stmt)
            items = list(result.scalars().all())

        return items, total


# ✅ Экземпляр CRUD
crud_domain = CRUDDomain(DomainModel)