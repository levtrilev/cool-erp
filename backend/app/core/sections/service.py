# backend/app/core/sections/service.py
"""Сервис разделов с аудитом удаления."""
import uuid
import logging

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.access.schemas import UserProtocol
from app.core.audit import service as audit_service
from app.core.sections.crud import crud_section
from app.core.sections.exceptions import SectionNotFoundError
from app.core.sections.models import SectionModel


logger = logging.getLogger(__name__)


class SectionService:
    """Сервис для управления разделами."""

    async def delete(
        self,
        db: AsyncSession,
        *,
        section_id: uuid.UUID,
        current_session: UserProtocol,
    ) -> SectionModel:
        """Удаление раздела с аудитом."""
        is_superadmin = bool(current_session.is_superadmin)
        is_admin = bool(current_session.is_admin)

        # 1. Загружаем ДО удаления (для снимка)
        section_before = await crud_section.get_for_user(
            db,
            section_id=section_id,
            tenant_id=current_session.tenant_id,
            is_superadmin=is_superadmin,
        )
        if not section_before:
            raise SectionNotFoundError("Раздел не найден")

        # 2. Удаляем
        section = await crud_section.delete_custom(
            db,
            section_id=section_id,
            tenant_id=current_session.tenant_id,
            user_id=current_session.id,
            is_admin=is_admin,
            is_superadmin=is_superadmin,
        )

        # 3. Аудит снимка (в сервисе, как у goods/roles/item_types)
        await audit_service.log_data_delete_snapshot(
            db,
            tenant_id=section.tenant_id or current_session.tenant_id,
            user_id=current_session.id,
            entity_type="section",
            entity_id=section.id,
            entity_name=section.name,
            obj=section_before,
        )

        # ⚠️ НЕ коммитим здесь — коммит в роутере (Правило №40, ч.8.1)
        return section


section_service = SectionService()