# backend/app/core/doctypes/service.py
"""Сервис типов документов с аудитом удаления."""
import uuid
import logging

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.access.schemas import UserProtocol
from app.core.audit import service as audit_service
from app.core.doctypes.crud import crud_doctype
from app.core.doctypes.models import DoctypeModel

logger = logging.getLogger(__name__)


class DoctypeService:
    """Сервис для управления типами документов."""

    async def delete(
        self,
        db: AsyncSession,
        *,
        doctype_id: uuid.UUID,
        current_session: UserProtocol,
    ) -> DoctypeModel:
        """Удаление типа документа с аудитом (только суперадмин)."""
        if not current_session.is_superadmin:
            raise PermissionError("Удаление типов документов доступно только суперадмину")

        # 1. Загружаем ДО удаления (для снимка аудита)
        doctype_before = await crud_doctype.get(db, id=doctype_id)
        if doctype_before is None:
            raise ValueError("Тип документа не найден")

        # ✅ 2. Собираем tenant_ids, так как это @property (не попадает в _extract_snapshot)
        tenant_ids_before = [t.id for t in doctype_before.tenants] if doctype_before.tenants else []

        extra_changes = {
            "tenant_ids": {"old": tenant_ids_before, "new": None}
        }

        # 3. Удаляем
        deleted = await crud_doctype.remove(db, id=doctype_id)
        if deleted is None:
            raise ValueError("Тип документа не найден")

        # 4. Аудит удаления (снимок полей + extra_changes)
        await audit_service.log_data_delete_snapshot(
            db,
            tenant_id=current_session.tenant_id,
            user_id=current_session.id,
            entity_type="doctype",
            entity_id=doctype_before.id,
            entity_name=doctype_before.doctype_name,
            obj=doctype_before,
            extra_changes=extra_changes,  # ✅ передаем tenant_ids
        )

        # ⚠️ НЕ коммитим здесь — коммит в роутере (Правило №40, ч.8.1)
        return deleted


doctype_service = DoctypeService()