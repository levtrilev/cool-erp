"""Реплики из других доменов для домена inventory."""
import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, text
from sqlalchemy.dialects.postgresql import ARRAY, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class InvSalesItemTypeReplicaModel(Base):
    """
    Реплика типов номенклатуры из домена sales.

    НЕ наследует миксины документов (DocumentAccessMixin, DocumentLifecycleMixin),
    так как это реплика данных, а не самостоятельный документ.
    Однако хранит ВСЕ поля контракта доступа (§3.3):
    tenant_id, section_id, author_id, or_tags, and_tags —
    это позволяет домену-получателю вычислять доступ через AccessService.

    Обновляется фоновым репликатором (см. core/events/replicator.py)
    через обработчик в handlers.py.
    """

    __tablename__ = "inv_sales_item_types_replica"
    __table_args__ = {"schema": "public"}

    # ID оригинала из домена sales
    # ⚠️ БЕЗ ForeignKey на sales_item_types.id — изоляция доменов
    item_type_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
    )

    # Скопированные данные (контракт payload SalesItemTypeService._publish_event)
    name: Mapped[str] = mapped_column(String(255), nullable=False)

    # Организация (для мультивенантной фильтрации)
    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        nullable=False,
        index=True,
    )

    # ──────────────────────────────────────────────
    # ✅ КОНТРАКТ ДОСТУПА (§3.3) — поля 2–5 (tenant_id выше)
    # Ссылки на таблицы ЯДРА (разрешены матрицей доступа)
    # ──────────────────────────────────────────────
    # Слой 2: Раздел (видимость)
    section_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("public.sections.id"),
        nullable=False,
        index=True,
    )
    # Слой 5: Автор (уровень «автор»)
    author_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("public.users.id"),
        nullable=False,
    )
    # Слой 4: Теги (ИЛИ / И)
    or_tags: Mapped[list[str] | None] = mapped_column(
        ARRAY(String(128)),
        nullable=True,
    )
    and_tags: Mapped[list[str] | None] = mapped_column(
        ARRAY(String(128)),
        nullable=True,
    )

    # Метаданные синхронизации
    replica_version: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=1,
        server_default=text("1"),
    )
    replica_synced_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=text("now()"),
    )
    is_deleted: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )