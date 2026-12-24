# backend/app/core/tenants/service.py
"""Сервис организаций с аудитом удаления."""
import uuid
import logging

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.access.schemas import UserProtocol
from app.core.audit import service as audit_service
from app.core.tenants.crud import crud_tenant
from app.core.tenants.models import TenantModel

logger = logging.getLogger(__name__)


class TenantService:
    """Сервис для управления организациями."""

    async def delete(
        self,
        db: AsyncSession,
        *,
        tenant_id: uuid.UUID,
        current_session: UserProtocol,
    ) -> TenantModel:
        """Удаление организации с аудитом.

        Блокируется только наличием пользователей организации. Инфраструктурные
        зависимости (permissions, roles, sections) удаляются каскадно в той же
        транзакции; связанные бизнес-записи по-прежнему блокируются FK.
        """
        if not current_session.is_superadmin:
            raise PermissionError("Удаление организаций доступно только суперадмину")

        # 1. Загружаем ДО удаления (для снимка аудита)
        tenant_before = await crud_tenant.get(db, id=tenant_id)
        if tenant_before is None:
            raise ValueError("Организация не найдена")

        # 2. Удаляем
        deleted = await crud_tenant.delete(db, id=tenant_id)
        if deleted is None:
            raise ValueError(
                "Невозможно удалить организацию: в ней есть пользователи. "
                "Сначала удалите всех пользователей."
            )

        # 3. Аудит удаления (снимок)
        await audit_service.log_data_delete_snapshot(
            db,
            tenant_id=tenant_before.id,  # для организации tenant_id = её собственный id
            user_id=current_session.id,
            entity_type="tenant",
            entity_id=tenant_before.id,
            entity_name=tenant_before.name,
            obj=tenant_before,
        )

        # ⚠️ НЕ коммитим здесь — коммит в роутере (Правило №40, ч.8.1)
        return deleted


tenant_service = TenantService()