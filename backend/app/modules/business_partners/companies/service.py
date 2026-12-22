"""Сервис компаний с публикацией событий репликации, контролем доступа и аудитом."""
import uuid
import logging
from typing import TYPE_CHECKING, cast
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import service as audit_service
from app.core.events.outbox import outbox
from app.modules.business_partners.companies.crud import crud_company
from app.modules.business_partners.companies.models import BpCompanyModel
from app.modules.business_partners.companies.schemas import (
    BpCompanyCreateSchema,
    BpCompanyUpdateSchema,
)
from app.modules.business_partners.companies.exceptions import (
    CompanyNotFoundError,
)
from app.core.access.schemas import DocumentAccessView, UserProtocol
from app.core.access.service import AccessService

# ✅ Избегаем циклического импорта — UserModel нужен только для типизации
if TYPE_CHECKING:
    from app.core.users.models import UserModel

logger = logging.getLogger(__name__)


# №47v2 §2.1: приватный хелпер в точке вызова; приватное имя crud.py сюда не импортируется.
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


class CompanyService:
    """Публичный сервис домена business_partners."""

    # ==================================================================
    # СОЗДАНИЕ КОМПАНИИ
    # ==================================================================
    async def create(
        self,
        db: AsyncSession,
        *,
        obj_in: BpCompanyCreateSchema,
        user: UserProtocol,
        user_id: uuid.UUID,
        current_tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> BpCompanyModel:
        """
        Создание компании + публикация события для репликации + аудит.

        Параметры:
            user: объект текущего пользователя (для author_id и created_by_user_id)
            user_id: ID пользователя (дублирует user.id для обратной совместимости)
            current_tenant_id: тенант сессии (используется, если tenant_id не передан)
        """
        # ✅ tenant_id: из схемы или из сессии
        tenant_id = obj_in.tenant_id or current_tenant_id
        if not is_superadmin and tenant_id != current_tenant_id:
            raise PermissionError("Нет доступа к другой организации")

        data_dict = obj_in.model_dump(exclude_unset=True)
        data_dict["tenant_id"] = tenant_id
        # ✅ author_id и created_by_user_id — из user
        data_dict["author_id"] = user.id
        data_dict["created_by_user_id"] = user.id

        company = BpCompanyModel(**data_dict)

        # ✅ Проверка права на создание через AccessService
        # Экземпляр новый, ещё не сохранён в БД (id=None).
        access_service = AccessService(db)
        access = await access_service.resolve_access(user, _access_view(company))

        # Для создания требуется минимум уровень 2 (Автор своей записи) или выше
        if access.level < 2:
            raise PermissionError("Нет права на создание контрагента")

        db.add(company)
        await db.flush()
        await db.refresh(company)

        # ✅ АУДИТ создания — в той же транзакции
        await audit_service.log_data_create(
            db,
            tenant_id=company.tenant_id,
            user_id=user_id,
            entity_type="company",
            entity_id=company.id,
            entity_name=company.name,
            changes=obj_in.model_dump(mode="json", exclude_unset=True),
        )

        # ✅ Публикация события с ПОЛНЫМ контрактом доступа (ТЗ §4.10.4)
        await self._publish_event(db, "business_partners.company.created", company)
        return company

    # ==================================================================
    # ОБНОВЛЕНИЕ КОМПАНИИ
    # ==================================================================
    async def update(
        self,
        db: AsyncSession,
        *,
        company_id: uuid.UUID,
        obj_in: BpCompanyUpdateSchema,
        user: "UserModel",  # ✅ НОВОЕ: для контроля доступа (level >= 2)
        user_id: uuid.UUID,
        current_tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> BpCompanyModel:
        """
        Обновление компании с проверкой блокировок, доступа и аудитом.

        Контроль доступа:
            - crud_company.save_with_version проверяет access.level >= 2
            - Если уровень < 2 — CompanyNotFoundError (404)
        """
        # ✅ 1. Собираем old_values ДО save_with_version — иначе diff пустой
        company_before = await crud_company.get_for_user(
            db,
            company_id=company_id,
            user=cast(UserProtocol, user),
            tenant_id=current_tenant_id,
            is_superadmin=is_superadmin,
        )
        if company_before is None:
            raise CompanyNotFoundError("Компания не найдена")

        patch = obj_in.model_dump(exclude_unset=True)
        old_values: dict[str, object] = {}
        for field in patch:
            old_values[field] = getattr(company_before, field, None)

        # ✅ 2. Сохранение
        updated = await crud_company.save_with_version(
            db,
            company_id=company_id,
            obj_in=obj_in,
            user=cast(UserProtocol, user),
            tenant_id=current_tenant_id,
            user_id=user_id,
            is_superadmin=is_superadmin,
        )

        # ✅ 3. Аудит обновления — в той же транзакции
        await audit_service.log_data_update(
            db,
            tenant_id=updated.tenant_id,
            user_id=user_id,
            entity_type="company",
            entity_id=updated.id,
            entity_name=updated.name,
            old_values=old_values,
            new_values=patch,
        )

        # ✅ Публикация события с ПОЛНЫМ контрактом доступа (ТЗ §4.10.4)
        await self._publish_event(db, "business_partners.company.updated", updated)
        return updated

    # ==================================================================
    # МЯГКОЕ УДАЛЕНИЕ КОМПАНИИ
    # ==================================================================
    async def delete(
        self,
        db: AsyncSession,
        *,
        company_id: uuid.UUID,
        user: "UserModel",  # ✅ НОВОЕ: для контроля доступа (can_delete)
        user_id: uuid.UUID,
        current_tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> BpCompanyModel:
        """
        Мягкое удаление компании с проверкой доступа, блокировки и снимком аудита.

        Контроль доступа:
            - crud_company.mark_deleted проверяет access.can_delete
            - Если can_delete = false — CompanyNotFoundError (404)
        """
        # ✅ 1. Загружаем компанию один раз (для снимка)
        company_before = await crud_company.get_for_user(
            db,
            company_id=company_id,
            user=cast(UserProtocol, user),
            tenant_id=current_tenant_id,
            is_superadmin=is_superadmin,
        )
        if company_before is None:
            raise CompanyNotFoundError("Компания не найдена")

        # ✅ 2. Удаление (проверка can_delete + блокировки внутри)
        deleted = await crud_company.mark_deleted(
            db,
            company_id=company_id,
            user=cast(UserProtocol, user),
            tenant_id=current_tenant_id,
            user_id=user_id,
            is_superadmin=is_superadmin,
        )

        # ✅ 3. Аудит удаления — снимок полей
        await audit_service.log_data_delete_snapshot(
            db,
            tenant_id=deleted.tenant_id,
            user_id=user_id,
            entity_type="company",
            entity_id=deleted.id,
            entity_name=deleted.name,
            obj=company_before,
        )

        # ✅ 4. Публикация события через _publish_event
        await self._publish_event(
            db, "business_partners.company.deleted", deleted, is_deleted=True
        )
        return deleted

    # ==================================================================
    # ПУБЛИКАЦИЯ СОБЫТИЙ ДЛЯ РЕПЛИКАЦИИ
    # ==================================================================
    async def _publish_event(
        self,
        db: AsyncSession,
        event_type: str,
        company: BpCompanyModel,
        *,
        is_deleted: bool = False,
    ) -> None:
        """
        Публикация события изменения компании для репликации.

        ⚠️ КРИТИЧНО (ТЗ репликации §4.10.4):
        payload ОБЯЗАН содержать все 5 полей контракта доступа:
        tenant_id, section_id, author_id, or_tags, and_tags.
        Без этих полей домен-получатель не сможет вычислить доступ
        через AccessService (нарушение Принципа 2.2 ТЗ).
        """
        await outbox.publish(
            db,
            event_type=event_type,
            source_domain="business_partners",
            aggregate_type="bp_companies",
            aggregate_id=company.id,
            payload={
                # Бизнес-данные
                "id": str(company.id),
                "name": company.name,
                "fullname": company.fullname,
                "inn": company.inn,
                # ✅ КОНТРАКТ ДОСТУПА (§3.3) — все 5 полей обязательны
                "tenant_id": str(company.tenant_id),
                "section_id": str(company.section_id),
                "author_id": str(company.author_id),
                "or_tags": list(company.or_tags or []),
                "and_tags": list(company.and_tags or []),
                "is_deleted": is_deleted,
            },
            ordering_key=f"business_partners:bp_companies:{company.id}",
        )


company_service = CompanyService()