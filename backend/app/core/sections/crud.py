# backend/app/core/sections/crud.py
import uuid
from datetime import datetime, timezone

from sqlalchemy import ColumnElement, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crud.base import CRUDBase
from app.core.notes.models import NotesModel
from app.core.sections.exceptions import (
    SectionHasDocumentsError,
    SectionNotAdminError,
    SectionNotFoundError,
    SectionProtectedError,
)
from app.core.sections.models import (
    PROTECTED_SECTION_TYPES,
    SectionModel,
    SectionType,
    tenant_default_section_name,
)
from app.core.sections.schemas import (
    SectionCreateSchema,
    SectionUpdateSchema,
    SectionSortField,
    SortOrder,
)


class CRUDSection(CRUDBase[SectionModel, SectionCreateSchema, SectionUpdateSchema]):
    """
    CRUD разделов.

    ✅ Правило №31: наследование от CRUDBase с явными дженериками.
    ✅ Используется self.model (не прямое имя класса).
    ✅ Только flush(); commit выполняется в роутере/сервисе.
    """

    async def list_for_user(
        self,
        db: AsyncSession,
        *,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
        target_tenant_id: uuid.UUID | None = None,
        skip: int = 0,
        limit: int = 100,
        search: str | None = None,
        filter_section_type: str | None = None,
        filter_tenant_id: uuid.UUID | None = None,
        sort_by: SectionSortField | None = None,
        sort_order: SortOrder = SortOrder.asc,
    ) -> tuple[list[SectionModel], int]:
        """
        Список разделов, видимых пользователю.

        Обычный пользователь видит:
        - Платформенные разделы (tenant_id IS NULL)
        - Разделы своей организации

        Суперадмин:
        - Без target_tenant_id — все разделы (страница списка разделов)
        - С target_tenant_id — платформенные + разделы указанной организации
          (используется при выборе разделов для роли конкретной организации)
        """
        model = self.model
        conditions: list[ColumnElement[bool]] = []

        if not is_superadmin:
            conditions.append(
                or_(
                    model.tenant_id.is_(None),
                    model.tenant_id == tenant_id,
                )
            )
        elif target_tenant_id is not None:
            conditions.append(
                or_(
                    model.tenant_id.is_(None),
                    model.tenant_id == target_tenant_id,
                )
            )

        if search:
            pattern = f"%{search}%"
            conditions.append(model.name.ilike(pattern))

        # ✅ Фильтр по типу раздела
        if filter_section_type:
            conditions.append(model.section_type == filter_section_type)

        # ✅ Фильтр по организации (только для админской таблицы)
        if filter_tenant_id:
            conditions.append(model.tenant_id == filter_tenant_id)

        # ✅ Сортировка
        order_column = model.name  # по умолчанию
        if sort_by:
            if sort_by == SectionSortField.by_name:
                order_column = model.name
            elif sort_by == SectionSortField.by_section_type:
                order_column = model.section_type
            elif sort_by == SectionSortField.by_updated_at:
                order_column = model.updated_at
            elif sort_by == SectionSortField.by_tenant_name:
                # tenant_name — денормализованное поле; если его нет в модели,
                # сортируем по tenant_id (или по имени организации через join).
                order_column = model.tenant_id
        order_clause = (
            order_column.desc() if sort_order == SortOrder.desc else order_column.asc()
        )

        count_stmt = select(func.count()).select_from(model)
        stmt = select(model).order_by(order_clause)

        if conditions:
            count_stmt = count_stmt.where(*conditions)
            stmt = stmt.where(*conditions)

        stmt = stmt.offset(skip).limit(limit)

        total = (await db.execute(count_stmt)).scalar_one()
        items = list((await db.execute(stmt)).scalars().all())
        return items, total

    async def get_for_user(
        self,
        db: AsyncSession,
        *,
        section_id: uuid.UUID,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> SectionModel | None:
        """Один раздел с проверкой доступности."""
        model = self.model

        conditions: list[ColumnElement[bool]] = [
            model.id == section_id,
        ]

        if not is_superadmin:
            conditions.append(
                or_(
                    model.tenant_id.is_(None),
                    model.tenant_id == tenant_id,
                )
            )

        stmt = select(model).where(*conditions)

        return (await db.execute(stmt)).scalar_one_or_none()

    async def create_custom(
        self,
        db: AsyncSession,
        *,
        obj_in: SectionCreateSchema,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_admin: bool,
        is_superadmin: bool,
    ) -> SectionModel:
        """
        Создание произвольного раздела.

        ТЗ §9: Создать/переименовать произвольный Раздел —
        только Администратор Организации или Суперадмин.
        """
        if not is_admin and not is_superadmin:
            raise SectionNotAdminError(
                "Создание разделов доступно только администратору или суперадмину"
            )

        model = self.model

        section = model(
            tenant_id=tenant_id,
            name=obj_in.name,
            description=obj_in.description,
            section_type=SectionType.CUSTOM,
            created_by_user_id=user_id,
            updated_by_user_id=user_id,
        )

        db.add(section)
        await db.flush()
        await db.refresh(section)

        return section

    async def create_tenant_default(
        self,
        db: AsyncSession,
        *,
        tenant_id: uuid.UUID,
        tenant_name: str,
    ) -> SectionModel:
        """
        Автоматическое создание раздела «Общий для организации».

        ТЗ §4.1: Общий для организации — создаётся автоматически
        при создании Организации. Удаление запрещено.
        """
        model = self.model

        section = model(
            tenant_id=tenant_id,
            name=tenant_default_section_name(tenant_name),
            description="Автоматически созданный раздел для организации",
            section_type=SectionType.TENANT_DEFAULT,
            created_by_user_id=None,
            updated_by_user_id=None,
        )

        db.add(section)
        await db.flush()
        await db.refresh(section)

        return section

    async def get_or_create_platform_default(
        self,
        db: AsyncSession,
    ) -> SectionModel:
        """
        Получение или создание платформенного раздела «Общий».

        ТЗ §4.1: Общий (платформенный) — создаётся при инициализации платформы.
        Удаление запрещено.
        """
        model = self.model

        stmt = select(model).where(model.section_type == SectionType.PLATFORM)
        existing = (await db.execute(stmt)).scalar_one_or_none()

        if existing is not None:
            return existing

        section = model(
            tenant_id=None,
            name="Общий",
            description="Общий платформенный раздел для всех организаций",
            section_type=SectionType.PLATFORM,
            created_by_user_id=None,
            updated_by_user_id=None,
        )

        db.add(section)
        await db.flush()
        await db.refresh(section)

        return section

    async def update_custom(
        self,
        db: AsyncSession,
        *,
        section_id: uuid.UUID,
        obj_in: SectionUpdateSchema,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_admin: bool,
        is_superadmin: bool,
    ) -> SectionModel:
        """
        Переименование произвольного раздела.

        ТЗ §4.1: Произвольный — изменяется Администратором Организации.
        ТЗ §4.1: Общий (платформенный) и Общий для организации —
        переименование запрещено.
        """
        if not is_admin and not is_superadmin:
            raise SectionNotAdminError(
                "Изменение разделов доступно только администратору или суперадмину"
            )

        section = await self.get_for_user(
            db,
            section_id=section_id,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )

        if section is None:
            raise SectionNotFoundError("Раздел не найден")

        if section.section_type in PROTECTED_SECTION_TYPES:
            raise SectionProtectedError(
                "Платформенные и общие разделы нельзя переименовывать"
            )

        if obj_in.name is not None:
            section.name = obj_in.name
        if obj_in.description is not None:
            section.description = obj_in.description

        section.updated_by_user_id = user_id
        section.updated_at = datetime.now(timezone.utc)

        await db.flush()
        await db.refresh(section)

        return section

    async def delete_custom(
        self,
        db: AsyncSession,
        *,
        section_id: uuid.UUID,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_admin: bool,
        is_superadmin: bool,
    ) -> SectionModel:
        """
        Удаление произвольного раздела.

        ТЗ §4.1: Произвольный — удаляется Администратором
        при отсутствии документов.
        ТЗ §4.1: Общий (платформенный) и Общий для организации —
        удаление запрещено.
        """
        if not is_admin and not is_superadmin:
            raise SectionNotAdminError(
                "Удаление разделов доступно только администратору или суперадмину"
            )

        section = await self.get_for_user(
            db,
            section_id=section_id,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )

        if section is None:
            raise SectionNotFoundError("Раздел не найден")

        if section.section_type in PROTECTED_SECTION_TYPES:
            raise SectionProtectedError(
                "Платформенные и общие разделы нельзя удалить"
            )

        docs_count = await db.scalar(
            select(func.count()).select_from(NotesModel).where(
                NotesModel.section_id == section_id,
                NotesModel.deleted_at.is_(None),
            )
        )

        if docs_count and docs_count > 0:
            raise SectionHasDocumentsError(
                f"Раздел содержит {docs_count} документ(ов) и не может быть удалён. "
                f"Сначала переместите или удалите документы."
            )

        await db.delete(section)
        await db.flush()

        return section

    async def get_sections_for_role(
        self,
        db: AsyncSession,
        *,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> list[SectionModel]:
        """
        Список всех разделов, доступных для назначения в роли.

        Используется в форме редактирования роли.
        """
        model = self.model

        conditions: list[ColumnElement[bool]] = []

        if not is_superadmin:
            conditions.append(
                or_(
                    model.tenant_id.is_(None),
                    model.tenant_id == tenant_id,
                )
            )

        stmt = select(model).order_by(model.name.asc())

        if conditions:
            stmt = stmt.where(*conditions)

        return list((await db.execute(stmt)).scalars().all())


crud_section = CRUDSection(SectionModel)