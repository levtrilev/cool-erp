"""CRUD для компаний с блокировками (Правило №40) и контролем доступа (ТЗ RBAC/ABAC §8)."""
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased
from sqlalchemy.sql.elements import ColumnElement

from app.core.access.schemas import AccessResult, DocumentAccessView, UserProtocol
from app.core.access.service import AccessService
from app.core.crud.base import CRUDBase
from app.core.doctypes.document_base import EDITING_LOCK_TIMEOUT_MINUTES
from app.core.schemas import SortOrder
from app.core.sections.models import SectionModel
from app.modules.business_partners.companies.exceptions import (
    CompanyEditingLockedError,
    CompanyNotFoundError,
    CompanyPermissionError,
    CompanyVersionConflictError,
)
from app.modules.business_partners.companies.models import BpCompanyModel
from app.modules.business_partners.companies.schemas import (
    BpCompanyCreateSchema,
    BpCompanySortField,
    BpCompanyUpdateSchema,
)
from app.modules.business_partners.regions_replica.models import BpSalesRegionsReplicaModel


def _access_view(company: BpCompanyModel) -> DocumentAccessView:
    """Явный маппинг компании в контракт resolve_access (без Protocol и cast)."""
    return DocumentAccessView(
        id=company.id,
        tenant_id=company.tenant_id,
        section_id=company.section_id,
        author_id=company.author_id,
        or_tags=company.or_tags,
        and_tags=company.and_tags,
        doctype=company.__tablename__,
    )


class CRUDCompany(
    CRUDBase[BpCompanyModel, BpCompanyCreateSchema, BpCompanyUpdateSchema]
):
    """CRUD для компаний с блокировками и контролем доступа."""

    # ==================================================================
    # ВСПОМОГАТЕЛЬНЫЙ МЕТОД: проверка доступа к одиночной записи
    # ==================================================================
    async def _ensure_visible_for_user(
        self,
        db: AsyncSession,
        *,
        company: BpCompanyModel,
        user: UserProtocol,
    ) -> None:
        """
        Проверка видимости компании для пользователя через AccessService.
        Если запись не видна — поднимает CompanyNotFoundError (ТЗ §2.3, §2.6:
        'запись не существует для пользователя').
        """
        access_service = AccessService(db)
        access = await access_service.resolve_access(user, _access_view(company))
        if not access.visible:
            raise CompanyNotFoundError("Компания не найдена")

    # ==================================================================
    # ЕДИНЫЙ БИЛДЕР УСЛОВИЙ (ревизия №18, п.32)
    # ==================================================================
    def _needs_joins(
        self,
        *,
        sort_by: BpCompanySortField | None,
        filter_section_id: uuid.UUID | None,
        filter_region_id: uuid.UUID | None,
    ) -> tuple[bool, bool]:
        """Возвращает (need_sections_join, need_regions_join)."""
        need_sections_join = (
            filter_section_id is not None
            or sort_by == BpCompanySortField.SECTION_NAME
        )
        need_regions_join = (
            filter_region_id is not None
            or sort_by == BpCompanySortField.REGION_NAME
        )
        return need_sections_join, need_regions_join

    def _list_conditions(
        self,
        *,
        access_filter: ColumnElement[bool],
        search: str | None,
        filter_section_id: uuid.UUID | None,
        filter_region_id: uuid.UUID | None,
        filter_is_customer: bool | None,
        filter_is_supplier: bool | None,
        filter_updated_from: datetime | None,
        filter_updated_to: datetime | None,
        region_alias: Any,
    ) -> list[ColumnElement[bool]]:
        """
        Единый билдер WHERE для `get_multi` и `get_position`.
        JOIN-ы (SectionModel / region_alias) добавляются вызывающим кодом по флагам.
        """
        model = self.model
        conditions: list[ColumnElement[bool]] = [
            model.deleted_at.is_(None),
            access_filter,
        ]

        if search:
            pattern = f"%{search}%"
            conditions.append(
                or_(
                    model.name.ilike(pattern),
                    model.fullname.ilike(pattern),
                    model.inn.ilike(pattern),
                )
            )

        if filter_section_id is not None:
            conditions.append(SectionModel.id == filter_section_id)

        if filter_region_id is not None:
            conditions.append(region_alias.region_id == filter_region_id)

        if filter_is_customer is not None:
            conditions.append(model.is_customer == filter_is_customer)

        if filter_is_supplier is not None:
            conditions.append(model.is_supplier == filter_is_supplier)

        # ✅ Приходит уже в UTC с фронтенда — сравниваем напрямую
        if filter_updated_from is not None:
            conditions.append(model.updated_at >= filter_updated_from)

        if filter_updated_to is not None:
            conditions.append(model.updated_at <= filter_updated_to)

        return conditions

    def _apply_order(
        self,
        stmt: Any,
        *,
        sort_by: BpCompanySortField | None,
        sort_order: SortOrder,
        region_alias: Any,
    ) -> Any:
        """
        Единый ORDER BY с tiebreaker `model.id.asc()` (п.32).

        NULL-семантика:
        - ASC  → NULLS LAST  (дефолт Postgres)
        - DESC → NULLS FIRST (дефолт Postgres, синхронно с `_before_predicate`)
        """
        model = self.model
        ascending = sort_order == SortOrder.ASC

        if sort_by == BpCompanySortField.NAME:
            col = model.name
            order = col.asc() if ascending else col.desc()
        elif sort_by == BpCompanySortField.INN:
            col = model.inn
            order = col.asc().nullslast() if ascending else col.desc().nullsfirst()
        elif sort_by == BpCompanySortField.SECTION_NAME:
            col = SectionModel.name
            order = col.asc() if ascending else col.desc()
        elif sort_by == BpCompanySortField.REGION_NAME:
            col = region_alias.name
            order = col.asc().nullslast() if ascending else col.desc().nullsfirst()
        elif sort_by == BpCompanySortField.IS_CUSTOMER:
            col = model.is_customer
            order = col.asc().nullslast() if ascending else col.desc().nullsfirst()
        elif sort_by == BpCompanySortField.IS_SUPPLIER:
            col = model.is_supplier
            order = col.asc().nullslast() if ascending else col.desc().nullsfirst()
        elif sort_by == BpCompanySortField.PHONE:
            col = model.phone
            order = col.asc().nullslast() if ascending else col.desc().nullsfirst()
        elif sort_by == BpCompanySortField.UPDATED_AT:
            col = model.updated_at
            order = col.asc().nullslast() if ascending else col.desc().nullsfirst()
        else:
            # Дефолтная сортировка — по имени, ASC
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
        sort_by: BpCompanySortField | None = None,
        sort_order: SortOrder = SortOrder.ASC,
        filter_section_id: uuid.UUID | None = None,
        filter_region_id: uuid.UUID | None = None,
        filter_is_customer: bool | None = None,
        filter_is_supplier: bool | None = None,
        filter_updated_from: datetime | None = None,
        filter_updated_to: datetime | None = None,
    ) -> tuple[list[BpCompanyModel], int]:
        """
        Список компаний с контролем доступа через AccessService.
        Фильтр включает ВСЕ 5 слоёв ТЗ RBAC/ABAC §3:
          Слой 1 (тенант) + Слой 2 (разделы роли) + Слой 3 (doctype/permission)
          + Слой 4 (теги) + Слой 5 (уровень ≥ 1 для видимости).
        """
        model = self.model

        # ✅ КРИТИЧНО: SQL-фильтр видимости через AccessService
        access_service = AccessService(db)
        access_filter = await access_service.build_access_filter(user, model)
        if access_filter is None:
            # Пользователю не видна ни одна запись (нет ролей / нет разделов /
            # не прошёл тег-фильтр для всех записей) — возвращаем пустой список.
            return [], 0

        need_sections_join, need_regions_join = self._needs_joins(
            sort_by=sort_by,
            filter_section_id=filter_section_id,
            filter_region_id=filter_region_id,
        )
        region_alias = aliased(BpSalesRegionsReplicaModel)

        stmt = select(model)
        count_stmt = select(func.count()).select_from(model)

        # ✅ JOIN с sections (если фильтр или сортировка по разделу)
        if need_sections_join:
            stmt = stmt.outerjoin(SectionModel, model.section_id == SectionModel.id)
            count_stmt = count_stmt.outerjoin(
                SectionModel, model.section_id == SectionModel.id
            )

        # ✅ JOIN с репликой регионов (если фильтр или сортировка по региону)
        if need_regions_join:
            stmt = stmt.outerjoin(
                region_alias, model.region_id == region_alias.region_id
            )
            count_stmt = count_stmt.outerjoin(
                region_alias, model.region_id == region_alias.region_id
            )

        conditions = self._list_conditions(
            access_filter=access_filter,
            search=search,
            filter_section_id=filter_section_id,
            filter_region_id=filter_region_id,
            filter_is_customer=filter_is_customer,
            filter_is_supplier=filter_is_supplier,
            filter_updated_from=filter_updated_from,
            filter_updated_to=filter_updated_to,
            region_alias=region_alias,
        )
        stmt = stmt.where(*conditions)
        count_stmt = count_stmt.where(*conditions)

        total: int = (await db.execute(count_stmt)).scalar_one() or 0

        stmt = self._apply_order(
            stmt,
            sort_by=sort_by,
            sort_order=sort_order,
            region_alias=region_alias,
        )
        stmt = stmt.offset(skip).limit(limit)
        items: list[BpCompanyModel] = list(
            (await db.execute(stmt)).scalars().all()
        )
        return items, total

    # ==================================================================
    # ПОЗИЦИЯ ЗАПИСИ (ревизия №18, п.32)
    # ==================================================================
    async def get_position(
        self,
        db: AsyncSession,
        *,
        company_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
        search: str | None = None,
        sort_by: BpCompanySortField | None = None,
        sort_order: SortOrder = SortOrder.ASC,
        filter_section_id: uuid.UUID | None = None,
        filter_region_id: uuid.UUID | None = None,
        filter_is_customer: bool | None = None,
        filter_is_supplier: bool | None = None,
        filter_updated_from: datetime | None = None,
        filter_updated_to: datetime | None = None,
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
            company_id=company_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if target is None:
            raise CompanyNotFoundError("Компания не найдена")

        # 2. conditions — единый билдер
        need_sections_join, need_regions_join = self._needs_joins(
            sort_by=sort_by,
            filter_section_id=filter_section_id,
            filter_region_id=filter_region_id,
        )
        region_alias = aliased(BpSalesRegionsReplicaModel)

        conditions = self._list_conditions(
            access_filter=access_filter,
            search=search,
            filter_section_id=filter_section_id,
            filter_region_id=filter_region_id,
            filter_is_customer=filter_is_customer,
            filter_is_supplier=filter_is_supplier,
            filter_updated_from=filter_updated_from,
            filter_updated_to=filter_updated_to,
            region_alias=region_alias,
        )

        # 3. total — COUNT по conditions (+ JOIN, если нужен)
        count_stmt = select(func.count()).select_from(model)
        if need_sections_join:
            count_stmt = count_stmt.outerjoin(
                SectionModel, model.section_id == SectionModel.id
            )
        if need_regions_join:
            count_stmt = count_stmt.outerjoin(
                region_alias, model.region_id == region_alias.region_id
            )
        count_stmt = count_stmt.where(*conditions)
        total = (await db.execute(count_stmt)).scalar_one() or 0

        # 4. вхождение цели в отфильтрованный набор
        in_set_stmt = select(model.id)
        if need_sections_join:
            in_set_stmt = in_set_stmt.outerjoin(
                SectionModel, model.section_id == SectionModel.id
            )
        if need_regions_join:
            in_set_stmt = in_set_stmt.outerjoin(
                region_alias, model.region_id == region_alias.region_id
            )
        in_set_stmt = in_set_stmt.where(*conditions, model.id == company_id)
        in_set = (await db.execute(in_set_stmt)).scalar_one_or_none()
        if in_set is None:
            return None, total

        # 5. before — предикат «строка строго раньше целевой»
        #    + отдельные select для section_name/region_name (не lazy-load,
        #    иначе MissingGreenlet в async — п.32).
        desc = sort_order == SortOrder.DESC

        if sort_by == BpCompanySortField.SECTION_NAME:
            section_name = (
                await db.execute(
                    select(SectionModel.name).where(
                        SectionModel.id == target.section_id
                    )
                )
            ).scalar_one_or_none()
            before = self._before_predicate(
                SectionModel.name, section_name, desc=desc, target_id=company_id
            )
            before_stmt = (
                select(func.count())
                .select_from(model)
                .outerjoin(SectionModel, model.section_id == SectionModel.id)
            )
        elif sort_by == BpCompanySortField.REGION_NAME:
            region_name = (
                await db.execute(
                    select(BpSalesRegionsReplicaModel.name).where(
                        BpSalesRegionsReplicaModel.region_id == target.region_id
                    )
                )
            ).scalar_one_or_none()
            before = self._before_predicate(
                region_alias.name, region_name, desc=desc, target_id=company_id
            )
            before_stmt = (
                select(func.count())
                .select_from(model)
                .outerjoin(region_alias, model.region_id == region_alias.region_id)
            )
        elif sort_by == BpCompanySortField.INN:
            before = self._before_predicate(
                model.inn, target.inn, desc=desc, target_id=company_id
            )
            before_stmt = select(func.count()).select_from(model)
        elif sort_by == BpCompanySortField.IS_CUSTOMER:
            before = self._before_predicate(
                model.is_customer, target.is_customer, desc=desc, target_id=company_id
            )
            before_stmt = select(func.count()).select_from(model)
        elif sort_by == BpCompanySortField.IS_SUPPLIER:
            before = self._before_predicate(
                model.is_supplier, target.is_supplier, desc=desc, target_id=company_id
            )
            before_stmt = select(func.count()).select_from(model)
        elif sort_by == BpCompanySortField.PHONE:
            before = self._before_predicate(
                model.phone, target.phone, desc=desc, target_id=company_id
            )
            before_stmt = select(func.count()).select_from(model)
        elif sort_by == BpCompanySortField.UPDATED_AT:
            before = self._before_predicate(
                model.updated_at, target.updated_at, desc=desc, target_id=company_id
            )
            before_stmt = select(func.count()).select_from(model)
        else:
            # NAME или дефолт
            before = self._before_predicate(
                model.name, target.name, desc=desc, target_id=company_id
            )
            before_stmt = select(func.count()).select_from(model)

        # 6. position — COUNT по conditions + before (+ JOIN, если нужен)
        if need_sections_join and sort_by != BpCompanySortField.SECTION_NAME:
            before_stmt = before_stmt.outerjoin(
                SectionModel, model.section_id == SectionModel.id
            )
        if need_regions_join and sort_by != BpCompanySortField.REGION_NAME:
            before_stmt = before_stmt.outerjoin(
                region_alias, model.region_id == region_alias.region_id
            )
        before_stmt = before_stmt.where(*conditions, before)
        position = (await db.execute(before_stmt)).scalar_one() or 0

        return position, total

    # ==================================================================
    # ОДНОЧНАЯ ЗАПИСЬ (ТЗ §2.3 — нет права на чтение ⇒ 404)
    # ==================================================================
    async def get_for_user(
        self,
        db: AsyncSession,
        *,
        company_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> BpCompanyModel | None:
        """
        Получение компании с контролем доступа.
        Возвращает None, если запись не видна пользователю (ТЗ §2.3).
        """
        model = self.model
        stmt = select(model).where(
            model.id == company_id,
            model.deleted_at.is_(None),
        )
        # Базовая тенантная фильтрация остаётся как дополнительная защита
        if not is_superadmin:
            stmt = stmt.where(model.tenant_id == tenant_id)

        company = (await db.execute(stmt)).scalar_one_or_none()
        if company is None:
            return None

        # ✅ Проверка доступа через AccessService (все 5 слоёв)
        access_service = AccessService(db)
        access = await access_service.resolve_access(user, _access_view(company))
        if not access.visible:
            # ТЗ §2.6: запись не существует для пользователя
            return None
        return company

    # ==================================================================
    # БЛОКИРОВКИ (Правило №40, часть 3) + контроль доступа
    # ==================================================================
    async def acquire_editing_lock(
        self,
        db: AsyncSession,
        *,
        company_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> BpCompanyModel:
        """Атомарный захват блокировки с учётом таймаута и контроля доступа."""
        model = self.model

        # 1.✅ СНАЧАЛА проверяем доступ — если пользователь не видит компанию,
        # он не должен иметь возможности даже попытаться её заблокировать.
        # Это также предотвращает раскрытие факта существования компании.
        company = await self.get_for_user(
            db,
            company_id=company_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if company is None:
            raise CompanyNotFoundError("Компания не найдена")

        # 2. ✅ КРИТИЧНО: Проверяем уровень доступа для блокировки (требуется >= 2)
        access_service = AccessService(db)
        access: AccessResult = await access_service.resolve_access(
            user, _access_view(company)
        )

        if access.level < 2:
            # raise PermissionError("Недостаточно прав для редактирования Компании")
            raise CompanyPermissionError("Недостаточно прав для редактирования Компании")

        now = datetime.now(timezone.utc)
        cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES)

        # ✅ Правило №40, часть 3.2: РОВНО ДВА условия для захвата
        conditions: list[ColumnElement[bool]] = [
            model.id == company_id,
            model.deleted_at.is_(None),
            or_(
                model.editing_by_user_id.is_(None),   # свободно
                model.editing_since < cutoff,          # истекло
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
            # Повторная проверка: компания может быть не найдена из-за
            # доступа, либо заблокирована другим пользователем.
            company = await self.get_for_user(
                db,
                company_id=company_id,
                user=user,
                tenant_id=tenant_id,
                is_superadmin=is_superadmin,
            )
            if company is None:
                raise CompanyNotFoundError("Компания не найдена")
            raise CompanyEditingLockedError("Компания уже редактируется")

        company = await self.get_for_user(
            db,
            company_id=company_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if company is None:
            raise CompanyNotFoundError("Компания не найдена")

        await db.flush()
        await db.refresh(company)
        return company

    async def release_editing_lock(
        self,
        db: AsyncSession,
        *,
        company_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> BpCompanyModel:
        """Освобождение блокировки владельцем или суперадмином."""
        company = await self.get_for_user(
            db,
            company_id=company_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if company is None:
            raise CompanyNotFoundError("Компания не найдена")

        if (
            not is_superadmin
            and company.editing_by_user_id is not None
            and company.editing_by_user_id != user_id
        ):
            raise CompanyEditingLockedError(
                "Блокировка принадлежит другому пользователю"
            )

        company.editing_by_user_id = None
        company.editing_since = None
        await db.flush()
        await db.refresh(company)
        return company

    # ==================================================================
    # СОХРАНЕНИЕ С ВЕРСИЕЙ (Правило №40, часть 5) + контроль доступа
    # ==================================================================
    async def save_with_version(
        self,
        db: AsyncSession,
        *,
        company_id: uuid.UUID,
        obj_in: BpCompanyUpdateSchema,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> BpCompanyModel:
        """Сохранение с проверкой обеих блокировок и контроля доступа."""
        model = self.model

        company = await self.get_for_user(
            db,
            company_id=company_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if company is None:
            raise CompanyNotFoundError("Компания не найдена")

        # ✅ Проверка уровня доступа: изменение требует минимум level >= 2
        # (автор для своей записи) или level >= 3 (редактор).
        # resolve_access уже вычислил доступ в get_for_user, но нам нужен
        # уровень — запрашиваем повторно (кэш AccessService не кэширует
        # между вызовами, но запросы дешёвые и идут в одной транзакции).
        access_service = AccessService(db)
        access = await access_service.resolve_access(user, _access_view(company))
        # level >= 2 означает «автор своей записи» или выше.
        # ТЗ §5.1: автор (2) может изменять только свои, редактор (3) — любые.
        if access.level < 2:
            # Нет права на изменение — для пользователя запись «не существует»
            # в контексте редактирования (ТЗ §2.3 + §5.4).
            raise CompanyNotFoundError("Компания не найдена")

        # ✅ Правило №40, часть 5.2: ЖЁСТКАЯ проверка пессимистической блокировки
        if (
            company.editing_by_user_id is not None
            and company.editing_by_user_id != user_id
            and not is_superadmin
        ):
            now = datetime.now(timezone.utc)
            cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES)
            if company.editing_since is None or company.editing_since > cutoff:
                raise CompanyEditingLockedError(
                    "Компания заблокирована другим пользователем для редактирования"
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
            model.id == company_id,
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
            raise CompanyVersionConflictError(
                "Компания изменена другим пользователем. Обновите данные."
            )

        await db.flush()
        await db.refresh(company)
        return company

    # ==================================================================
    # МЯГКОЕ УДАЛЕНИЕ (Правило №40, часть 6) + контроль доступа
    # ==================================================================
    async def mark_deleted(
        self,
        db: AsyncSession,
        *,
        company_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> BpCompanyModel:
        """Мягкое удаление с проверкой блокировки и контроля доступа."""
        company = await self.get_for_user(
            db,
            company_id=company_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if company is None:
            raise CompanyNotFoundError("Компания не найдена")

        # ✅ Проверка права на удаление:
        # ТЗ §5.2.4: can_delete = (флаг из роли) OR (level >= 2).
        # AccessService уже вычислил can_delete в resolve_access.
        access_service = AccessService(db)
        access = await access_service.resolve_access(user, _access_view(company))
        if not access.can_delete:
            raise CompanyNotFoundError("Компания не найдена")

        # ✅ Правило №40, часть 6.1: проверка блокировки перед удалением
        if (
            company.editing_by_user_id is not None
            and company.editing_by_user_id != user_id
            and not is_superadmin
        ):
            now = datetime.now(timezone.utc)
            cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES)
            if company.editing_since is None or company.editing_since > cutoff:
                raise CompanyEditingLockedError(
                    "Компания заблокирована другим пользователем и не может быть удалена"
                )

        company.deleted_at = datetime.now(timezone.utc)
        company.deleted_by_user_id = user_id
        company.updated_by_user_id = user_id
        company.editing_by_user_id = None
        company.editing_since = None
        company.version = company.version + 1
        await db.flush()
        await db.refresh(company)
        return company


crud_company = CRUDCompany(BpCompanyModel)