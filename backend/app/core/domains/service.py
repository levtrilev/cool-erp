# backend/app/core/domains/service.py
"""Сервис доменов с аудитом удаления."""
import uuid
import logging
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import service as audit_service
from app.core.domains.crud import crud_domain
from app.core.domains.models import DomainModel

logger = logging.getLogger(__name__)


class DomainService:
    """Сервис для управления доменами."""

    async def delete(
        self,
        db: AsyncSession,
        *,
        domain_id: uuid.UUID,
        current_session: Any,
    ) -> DomainModel:
        """Удаление домена с аудитом (только суперадмин)."""
        # 1. Загружаем ДО удаления (для снимка аудита)
        domain_before = await crud_domain.get(db, id=domain_id)
        if domain_before is None:
            raise ValueError("Домен не найден")

        # 2. Удаляем
        deleted = await crud_domain.remove(db, id=domain_id)
        if deleted is None:
            raise ValueError("Домен не найден")

        # 3. Аудит удаления
        await audit_service.log_data_delete_snapshot(
            db,
            tenant_id=current_session.tenant_id,
            user_id=current_session.id,
            entity_type="domain",
            entity_id=domain_before.id,
            entity_name=domain_before.name,
            obj=domain_before,
        )

        return deleted


domain_service = DomainService()