import uuid
from typing import Optional, Tuple, List

from sqlalchemy import select, delete, insert, func, asc, desc
from sqlalchemy.ext.asyncio import AsyncSession
from fastapi import HTTPException

from app.core.crud.base import CRUDBase, with_db_error_handling
from app.core.doctypes.models import DoctypeModel, doctype_tenants
from app.core.doctypes.schemas import (
    DoctypeCreateSchema,
    DoctypeUpdateSchema,
)


class CRUDDoctype(CRUDBase[DoctypeModel, DoctypeCreateSchema, DoctypeUpdateSchema]):
    """
    CRUD для типов документов.
    - create/update: синхронизация M2M tenant_ids.
    - get_multi_paginated: поиск по 2 полям, фильтры по is_active/domain_id, сортировка.
    """

    async def create(
        self,
        db: AsyncSession,
        obj_in: DoctypeCreateSchema,
        user_id: Optional[uuid.UUID] = None,     
        tenant_id: Optional[uuid.UUID] = None,    
        user_is_superadmin: bool = False,         
    ) -> DoctypeModel:
        if not user_is_superadmin:
            raise HTTPException(status_code=403, detail="Только для суперадмина")

        # Проверка уникальности
        stmt = select(self.model).where(self.model.doctype == obj_in.doctype)
        if (await db.execute(stmt)).scalar_one_or_none():
            raise HTTPException(
                status_code=400,
                detail=f"Тип документа '{obj_in.doctype}' уже существует",
            )

        # Создаём объект без tenant_ids (M2M связь)
        db_obj = self.model(**obj_in.model_dump(exclude={"tenant_ids"}))
        db.add(db_obj)
        await db.flush()

        # Синхронизация M2M
        if obj_in.tenant_ids:
            await db.execute(
                insert(doctype_tenants),
                [{"doctype_id": db_obj.id, "tenant_id": tid} for tid in obj_in.tenant_ids],
            )

        await db.commit()
        await db.refresh(db_obj)
        return db_obj

    async def update(
        self,
        db: AsyncSession,
        db_obj: DoctypeModel,
        obj_in: DoctypeUpdateSchema,
        user_id: Optional[uuid.UUID] = None,   
        tenant_id: Optional[uuid.UUID] = None,   
        user_is_superadmin: bool = False,         
    ) -> DoctypeModel:
        if not user_is_superadmin:
            raise HTTPException(status_code=403, detail="Только для суперадмина")

        item_id = db_obj.id
        update_data = obj_in.model_dump(exclude_unset=True, exclude={"tenant_ids"})

        # Проверка уникальности doctype
        if "doctype" in update_data and update_data["doctype"] != db_obj.doctype:
            stmt_check = select(self.model).where(self.model.doctype == update_data["doctype"])
            if (await db.execute(stmt_check)).scalar_one_or_none():
                raise HTTPException(
                    status_code=400,
                    detail=f"Тип документа '{update_data['doctype']}' уже существует",
                )

        # Обновляем обычные поля
        for key, value in update_data.items():
            setattr(db_obj, key, value)

        # Перезапись M2M (если передана)
        if obj_in.tenant_ids is not None:
            await db.execute(
                delete(doctype_tenants).where(doctype_tenants.c.doctype_id == item_id)
            )
            if obj_in.tenant_ids:
                await db.execute(
                    insert(doctype_tenants),
                    [{"doctype_id": item_id, "tenant_id": tid} for tid in obj_in.tenant_ids],
                )

        await db.commit()
        await db.refresh(db_obj)
        return db_obj

    @with_db_error_handling("get_multi_paginated")
    async def get_multi_paginated(
        self,
        db: AsyncSession,
        tenant_id: uuid.UUID,
        skip: int = 0,
        limit: int = 100,
        search: Optional[str] = None,
        search_field: str = "doctype_name",
        user_is_superadmin: bool = False,
        target_tenant_id: Optional[uuid.UUID] = None,
        domain_id: Optional[uuid.UUID] = None,
        is_active: Optional[bool] = None,
        sort_by: Optional[str] = None,
        sort_order: Optional[str] = None,
    ) -> Tuple[List[DoctypeModel], int]:
        stmt = select(self.model)
        count_stmt = select(func.count()).select_from(self.model)

        if domain_id:
            stmt = stmt.where(self.model.domain_id == domain_id)
            count_stmt = count_stmt.where(self.model.domain_id == domain_id)

        if is_active is not None:
            stmt = stmt.where(self.model.is_active == is_active)
            count_stmt = count_stmt.where(self.model.is_active == is_active)

        if target_tenant_id:
            stmt = stmt.join(doctype_tenants).where(doctype_tenants.c.tenant_id == target_tenant_id)
            count_stmt = count_stmt.join(doctype_tenants).where(doctype_tenants.c.tenant_id == target_tenant_id)
        elif not user_is_superadmin and tenant_id:
            stmt = stmt.join(doctype_tenants).where(doctype_tenants.c.tenant_id == tenant_id)
            count_stmt = count_stmt.join(doctype_tenants).where(doctype_tenants.c.tenant_id == tenant_id)

        if search:
            search_filter = self.model.doctype.ilike(f"%{search}%") | self.model.doctype_name.ilike(f"%{search}%")
            stmt = stmt.where(search_filter)
            count_stmt = count_stmt.where(search_filter)

        total = (await db.execute(count_stmt)).scalar_one()

        # ✅  СОРТИРОВКИ
        from app.core.domains.models import DomainModel
        
        if sort_by == "domain_name":
            stmt = stmt.join(DomainModel, self.model.domain_id == DomainModel.id)
            order_column = DomainModel.name
            stmt = stmt.order_by(desc(order_column) if sort_order == "desc" else asc(order_column))
            
        elif sort_by == "tenants":
            # ✅ Сортировка по количеству организаций (M2M)
            # Используем outer join и group by, чтобы посчитать количество
            stmt = stmt.outerjoin(doctype_tenants, self.model.id == doctype_tenants.c.doctype_id)
            stmt = stmt.group_by(self.model.id)
            
            # Считаем количество тенантов
            order_column = func.count(doctype_tenants.c.tenant_id)
            stmt = stmt.order_by(desc(order_column) if sort_order == "desc" else asc(order_column))
            
        elif sort_by and hasattr(self.model, sort_by):
            # Обычная сортировка по полям таблицы doctypes
            order_column = getattr(self.model, sort_by)
            stmt = stmt.order_by(desc(order_column) if sort_order == "desc" else asc(order_column))
        else:
            stmt = stmt.order_by(self.model.doctype_name)

        stmt = stmt.offset(skip).limit(limit)
        items = list((await db.execute(stmt)).scalars().all())
        return items, total

crud_doctype = CRUDDoctype(DoctypeModel)