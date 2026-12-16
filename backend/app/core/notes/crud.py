"""CRUD для заметок с блокировками (Правило №40) и контролем доступа (ТЗ RBAC/ABAC §8)."""
import uuid
from datetime import date, datetime, time, timedelta, timezone
from typing import Any

from sqlalchemy import and_, func, or_, select, update, Select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement
from sqlalchemy.orm.attributes import InstrumentedAttribute
from typing import TypeVar, cast as typing_cast

from app.core.schemas import SortOrder
from app.core.access.service import AccessService, DocumentProtocol
from app.core.access.schemas import AccessResult, UserProtocol
from app.core.crud.base import CRUDBase
from app.core.doctypes.document_base import EDITING_LOCK_TIMEOUT_MINUTES
from app.core.notes.exceptions import (
    NoteEditingLockedError,
    NoteNotFoundError,
    NotePermissionError,
    NoteVersionConflictError,
    SectionNotInTenantError,
)
from app.core.notes.models import NotesModel
from app.core.notes.schemas import (
    NoteCreateSchema,
    NoteSortField,
    NoteUpdateSchema,
)
from app.core.sections.models import SectionModel, SectionType
from app.core.users.models import UserModel

_T = TypeVar("_T")


class CRUDNote(CRUDBase[NotesModel, NoteCreateSchema, NoteUpdateSchema]):
    """CRUD для заметок с блокировками и контролем доступа."""

    # ==================================================================
    # ВСПОМОГАТЕЛЬНЫЙ МЕТОД: проверка доступа к одиночной записи
    # ==================================================================
    async def _ensure_visible_for_user(
        self,
        db: AsyncSession,
        *,
        note: NotesModel,
        user: UserProtocol,
    ) -> None:
        """
        Проверка видимости заметки для пользователя через AccessService.
        Если запись не видна — поднимает NoteNotFoundError.
        """
        access_service = AccessService(db)
        note_doc: DocumentProtocol = typing_cast("DocumentProtocol", note)
        access = await access_service.resolve_access(user, note_doc)
        if not access.visible:
            raise NoteNotFoundError("Заметка не найдена")

    # ==================================================================
    # ОБЩИЙ БИЛДЕР УСЛОВИЙ: get_multi И get_position (ревизия №18)
    # ==================================================================
    def _list_conditions(
        self,
        *,
        search: str | None,
        filter_title: str | None,
        filter_doc_number: str | None,
        filter_doc_date: date | None,
        filter_doc_status: str | None,
        filter_section_name: str | None,
        filter_updated_at: date | None,
        filter_author_id: uuid.UUID | None,
        filter_section_id: uuid.UUID | None,
        filter_updated_from: datetime | None,
        filter_updated_to: datetime | None,
        access_filter: ColumnElement[bool],
    ) -> list[ColumnElement[bool]]:
        model = self.model
        conditions: list[ColumnElement[bool]] = [
            model.deleted_at.is_(None),
            access_filter,
        ]
        if search:
            pattern: str = f"%{search}%"
            conditions.append(
                or_(model.title.ilike(pattern), model.content.ilike(pattern))
            )
        if filter_title:
            conditions.append(model.title.ilike(f"%{filter_title}%"))
        if filter_doc_number:
            conditions.append(model.doc_number.ilike(f"%{filter_doc_number}%"))
        if filter_doc_date is not None:
            conditions.append(model.doc_date == filter_doc_date)
        if filter_doc_status:
            conditions.append(model.doc_status == filter_doc_status)
        if filter_section_name:
            conditions.append(SectionModel.name.ilike(f"%{filter_section_name}%"))
        if filter_updated_at is not None:
            day_start = datetime.combine(
                filter_updated_at, time.min, tzinfo=timezone.utc
            )
            day_end = day_start + timedelta(days=1)
            conditions.append(
                and_(model.updated_at >= day_start, model.updated_at < day_end)
            )
        if filter_author_id is not None:
            conditions.append(model.author_id == filter_author_id)
        if filter_section_id is not None:
            conditions.append(SectionModel.id == filter_section_id)
        if filter_updated_from is not None:
            conditions.append(model.updated_at >= filter_updated_from)
        if filter_updated_to is not None:
            conditions.append(model.updated_at <= filter_updated_to)
        return conditions

    def _needs_section_join(
        self,
        *,
        sort_by: NoteSortField | None,
        filter_section_name: str | None,
        filter_section_id: uuid.UUID | None,
    ) -> bool:
        return (
            filter_section_name is not None
            or filter_section_id is not None
            or sort_by == NoteSortField.SECTION_NAME
        )

    def _needs_user_join(self, *, sort_by: NoteSortField | None) -> bool:
        return sort_by == NoteSortField.AUTHOR_NAME

    # ==================================================================
    # ЕДИНЫЙ ORDER BY с tiebreaker (ревизия №18)
    # ==================================================================
    def _apply_order(
        self,
        stmt: Select[tuple[NotesModel]],
        *,
        sort_by: NoteSortField | None,
        sort_order: SortOrder,
    ) -> Select[tuple[NotesModel]]:
        model = self.model
        ascending: bool = sort_order == SortOrder.ASC
        if sort_by == NoteSortField.TITLE:
            stmt = stmt.order_by(
                model.title.asc() if ascending else model.title.desc()
            )
        elif sort_by == NoteSortField.DOC_NUMBER:
            stmt = stmt.order_by(
                model.doc_number.asc() if ascending else model.doc_number.desc()
            )
        elif sort_by == NoteSortField.DOC_DATE:
            if ascending:
                stmt = stmt.order_by(model.doc_date.asc().nullslast())
            else:
                # ✅ Синхронизировано с _before_predicate: DESC → NULLS FIRST
                # (дефолт Postgres). Раньше было .nullslast() — рассинхрон.
                stmt = stmt.order_by(model.doc_date.desc().nullsfirst())
        elif sort_by == NoteSortField.DOC_STATUS:
            stmt = stmt.order_by(
                model.doc_status.asc() if ascending else model.doc_status.desc()
            )
        elif sort_by == NoteSortField.SECTION_NAME:
            stmt = stmt.order_by(
                SectionModel.name.asc() if ascending else SectionModel.name.desc()
            )
        elif sort_by == NoteSortField.UPDATED_AT:
            stmt = stmt.order_by(
                model.updated_at.asc() if ascending else model.updated_at.desc()
            )
        elif sort_by == NoteSortField.AUTHOR_NAME:
            stmt = stmt.order_by(
                UserModel.name.asc() if ascending else UserModel.name.desc()
            )
        else:
            stmt = stmt.order_by(model.created_at.desc())
        # ✅ Tiebreaker для стабильной пагинации и позиции
        return stmt.order_by(model.id.asc())

    # ==================================================================
    # ПРЕДИКАТ «строка строго раньше целевой», зеркалит _apply_order
    # Дефолты Postgres: ASC NULLS LAST, DESC NULLS FIRST; tiebreaker id ASC.
    # ==================================================================
    def _before_predicate(
        self,
        column: InstrumentedAttribute[_T],
        value: _T | None,
        *,
        desc: bool,
        target_id: uuid.UUID,
    ) -> ColumnElement[bool]:
        model = self.model
        if desc:
            if value is None:
                return and_(column.is_(None), model.id < target_id)
            return or_(
                column.is_(None),
                column > value,
                and_(column == value, model.id < target_id),
            )
        if value is None:
            return or_(
                column.is_not(None),
                and_(column.is_(None), model.id < target_id),
            )
        return or_(column < value, and_(column == value, model.id < target_id))

    # ==================================================================
    # СПИСОК (ТЗ §2.6 — RLS-семантика) + СОРТИРОВКА + ФИЛЬТРЫ (SQL)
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
        sort_by: NoteSortField | None = None,
        sort_order: SortOrder = SortOrder.ASC,
        filter_title: str | None = None,
        filter_doc_number: str | None = None,
        filter_doc_date: date | None = None,
        filter_doc_status: str | None = None,
        filter_section_name: str | None = None,
        filter_updated_at: date | None = None,
        filter_author_id: uuid.UUID | None = None,
        filter_section_id: uuid.UUID | None = None,
        filter_updated_from: datetime | None = None,
        filter_updated_to: datetime | None = None,
    ) -> tuple[list[NotesModel], int]:
        model = self.model
        access_service = AccessService(db)
        access_filter = await access_service.build_access_filter(user, model)
        if access_filter is None:
            return [], 0

        conditions = self._list_conditions(
            search=search,
            filter_title=filter_title,
            filter_doc_number=filter_doc_number,
            filter_doc_date=filter_doc_date,
            filter_doc_status=filter_doc_status,
            filter_section_name=filter_section_name,
            filter_updated_at=filter_updated_at,
            filter_author_id=filter_author_id,
            filter_section_id=filter_section_id,
            filter_updated_from=filter_updated_from,
            filter_updated_to=filter_updated_to,
            access_filter=access_filter,
        )
        stmt = select(model).where(*conditions)
        count_stmt = select(func.count()).select_from(model).where(*conditions)

        if self._needs_section_join(
            sort_by=sort_by,
            filter_section_name=filter_section_name,
            filter_section_id=filter_section_id,
        ):
            stmt = stmt.join(SectionModel, model.section_id == SectionModel.id)
            count_stmt = count_stmt.join(
                SectionModel, model.section_id == SectionModel.id
            )

        if self._needs_user_join(sort_by=sort_by):
            stmt = stmt.join(UserModel, model.author_id == UserModel.id)
            # ✅ count_stmt не нужен JOIN с UserModel — нет условий по UserModel
            # (filter_author_id → model.author_id == ..., без JOIN).

        total: int = (await db.execute(count_stmt)).scalar_one() or 0
        stmt = self._apply_order(stmt, sort_by=sort_by, sort_order=sort_order)
        stmt = stmt.offset(skip).limit(limit)
        items: list[NotesModel] = list((await db.execute(stmt)).scalars().all())
        return items, total

    # ==================================================================
    # ПОЗИЦИЯ ЗАПИСИ В ТОМ ЖЕ НАБОРЕ, ЧТО И СПИСОК (ревизия №18)
    # ==================================================================
    async def get_position(
        self,
        db: AsyncSession,
        *,
        note_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
        search: str | None = None,
        sort_by: NoteSortField | None = None,
        sort_order: SortOrder = SortOrder.ASC,
        filter_title: str | None = None,
        filter_doc_number: str | None = None,
        filter_doc_date: date | None = None,
        filter_doc_status: str | None = None,
        filter_section_name: str | None = None,
        filter_updated_at: date | None = None,
        filter_author_id: uuid.UUID | None = None,
        filter_section_id: uuid.UUID | None = None,
        filter_updated_from: datetime | None = None,
        filter_updated_to: datetime | None = None,
    ) -> tuple[int | None, int]:
        """0-based позиция записи в том же наборе, что и get_multi.

        None — запись видима, но не попадает под активные фильтры/поиск.
        NoteNotFoundError — запись не найдена или не видна (RLS §2.3).
        """
        model = self.model
        access_service = AccessService(db)
        access_filter = await access_service.build_access_filter(user, model)
        if access_filter is None:
            raise NoteNotFoundError("Заметка не найдена")

        # Видимость цели — как в списке (base_where + access_filter),
        # без фильтров колонок.
        target = (
            await db.execute(
                select(model).where(
                    model.id == note_id,
                    model.deleted_at.is_(None),
                    access_filter,
                )
            )
        ).scalar_one_or_none()
        if target is None:
            raise NoteNotFoundError("Заметка не найдена")

        conditions = self._list_conditions(
            search=search,
            filter_title=filter_title,
            filter_doc_number=filter_doc_number,
            filter_doc_date=filter_doc_date,
            filter_doc_status=filter_doc_status,
            filter_section_name=filter_section_name,
            filter_updated_at=filter_updated_at,
            filter_author_id=filter_author_id,
            filter_section_id=filter_section_id,
            filter_updated_from=filter_updated_from,
            filter_updated_to=filter_updated_to,
            access_filter=access_filter,
        )
        join_for_filter: bool = self._needs_section_join(
            sort_by=sort_by,
            filter_section_name=filter_section_name,
            filter_section_id=filter_section_id,
        )
        join_for_sort_section: bool = sort_by == NoteSortField.SECTION_NAME
        join_for_sort_user: bool = sort_by == NoteSortField.AUTHOR_NAME

        total_stmt = select(func.count()).select_from(model).where(*conditions)
        if join_for_filter:
            total_stmt = total_stmt.join(
                SectionModel, model.section_id == SectionModel.id
            )
        total: int = (await db.execute(total_stmt)).scalar_one() or 0

        # Проверка: запись входит в отфильтрованный набор?
        in_set_stmt = select(model.id).where(model.id == note_id, *conditions)
        if join_for_filter:
            in_set_stmt = in_set_stmt.join(
                SectionModel, model.section_id == SectionModel.id
            )
        if (await db.execute(in_set_stmt)).first() is None:
            return None, total

        descending: bool = sort_order == SortOrder.DESC
        before: ColumnElement[bool]
        if sort_by == NoteSortField.TITLE:
            before = self._before_predicate(
                model.title, target.title, desc=descending, target_id=note_id
            )
        elif sort_by == NoteSortField.DOC_NUMBER:
            before = self._before_predicate(
                model.doc_number, target.doc_number, desc=descending, target_id=note_id
            )
        elif sort_by == NoteSortField.DOC_DATE:
            before = self._before_predicate(
                model.doc_date, target.doc_date, desc=descending, target_id=note_id
            )
        elif sort_by == NoteSortField.DOC_STATUS:
            before = self._before_predicate(
                model.doc_status, target.doc_status, desc=descending, target_id=note_id
            )
        elif sort_by == NoteSortField.SECTION_NAME:
            # ✅ Отдельный SELECT вместо target.section.name — устраняет
            # MissingGreenlet (lazy-load relationship в async).
            section_name: str | None = (
                await db.execute(
                    select(SectionModel.name).where(
                        SectionModel.id == target.section_id
                    )
                )
            ).scalar_one_or_none()
            before = self._before_predicate(
                SectionModel.name, section_name, desc=descending, target_id=note_id
            )
        elif sort_by == NoteSortField.UPDATED_AT:
            before = self._before_predicate(
                model.updated_at, target.updated_at, desc=descending, target_id=note_id
            )
        elif sort_by == NoteSortField.AUTHOR_NAME:
            # ✅ Отдельный SELECT вместо target.author.name — устраняет
            # MissingGreenlet (lazy-load relationship в async).
            author_name: str | None = (
                await db.execute(
                    select(UserModel.name).where(UserModel.id == target.author_id)
                )
            ).scalar_one_or_none()
            before = self._before_predicate(
                UserModel.name, author_name, desc=descending, target_id=note_id
            )
        else:
            before = self._before_predicate(
                model.created_at, target.created_at, desc=True, target_id=note_id
            )

        position_stmt = select(func.count()).select_from(model).where(*conditions, before)
        if join_for_filter or join_for_sort_section:
            position_stmt = position_stmt.join(
                SectionModel, model.section_id == SectionModel.id
            )
        if join_for_sort_user:
            position_stmt = position_stmt.join(
                UserModel, model.author_id == UserModel.id
            )
        position: int = (await db.execute(position_stmt)).scalar_one() or 0
        return position, total

    # ==================================================================
    # ОДНОЧНАЯ ЗАПИСЬ (ТЗ §2.3 — нет права на чтение ⇒ 404)
    # ==================================================================
    async def get_for_user(
        self,
        db: AsyncSession,
        *,
        note_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> NotesModel | None:
        """
        Получение заметки с контролем доступа.

        Видимость определяется ТЕМ ЖЕ SQL-фильтром, что и список (get_multi):
        AccessService.build_access_filter реализует все 5 слоёв ТЗ RBAC/ABAC §3
        и исключение платформенного раздела «Общий» (§3.1.2.1).

        Отдельный жёсткий фильтр tenant_id здесь недопустим: он отсекает
        кросс-организационные документы раздела «Общий», которые список
        показывает, — запись видна в списке, но не открывается (404).
        """
        model = self.model
        access_service = AccessService(db)
        access_filter = await access_service.build_access_filter(user, model)
        if access_filter is None:
            return None
        stmt = select(model).where(
            model.id == note_id,
            model.deleted_at.is_(None),
            access_filter,
        )
        return (await db.execute(stmt)).scalar_one_or_none()

    # ==================================================================
    # СОЗДАНИЕ (ТЗ §5 — создание требует уровень ≥ 2)
    # ==================================================================
    async def create_for_user(
        self,
        db: AsyncSession,
        *,
        obj_in: NoteCreateSchema,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> NotesModel:
        """Создание заметки с заполнением контракта из сессии."""
        model = self.model

        section_stmt = select(SectionModel).where(SectionModel.id == obj_in.section_id)
        section = (await db.execute(section_stmt)).scalar_one_or_none()
        if section is None:
            raise SectionNotInTenantError("Раздел не найден")

        if section.section_type == SectionType.PLATFORM and not is_superadmin:
            raise NotePermissionError(
                "Создание документов в разделе «Общий» доступно только Суперадмину"
            )

        if (
            section.tenant_id is not None
            and section.tenant_id != tenant_id
            and not is_superadmin
        ):
            raise SectionNotInTenantError("Раздел недоступен в этой организации")

        note = model(
            title=obj_in.title,
            content=obj_in.content,
            section_id=obj_in.section_id,
            doc_status=obj_in.doc_status,
            doc_number=obj_in.doc_number,
            doc_date=obj_in.doc_date,
            or_tags=obj_in.or_tags,
            and_tags=obj_in.and_tags,
            tenant_id=tenant_id,
            author_id=user.id,
            created_by_user_id=user.id,
            updated_by_user_id=user.id,
        )

        access_service = AccessService(db)
        note_doc: DocumentProtocol = typing_cast("DocumentProtocol", note)
        access: AccessResult = await access_service.resolve_access(user, note_doc)
        if access.level < 2:
            raise NotePermissionError("Нет права на создание заметки")

        db.add(note)
        await db.flush()
        await db.refresh(note)
        return note

    # ==================================================================
    # БЛОКИРОВКИ (Правило №40, часть 3) + контроль доступа
    # ==================================================================
    async def acquire_editing_lock(
        self,
        db: AsyncSession,
        *,
        note_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> NotesModel:
        """Атомарный захват блокировки с учётом таймаута и контроля доступа."""
        model = self.model

        note = await self.get_for_user(
            db,
            note_id=note_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if note is None:
            raise NoteNotFoundError("Заметка не найдена")

        access_service = AccessService(db)
        note_doc: DocumentProtocol = typing_cast("DocumentProtocol", note)
        access: AccessResult = await access_service.resolve_access(user, note_doc)
        if access.level < 2:
            raise NotePermissionError("Недостаточно прав для редактирования заметки")

        now = datetime.now(timezone.utc)
        cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES)

        conditions: list[ColumnElement[bool]] = [
            model.id == note_id,
            model.deleted_at.is_(None),
            or_(
                model.editing_by_user_id.is_(None),
                model.editing_since < cutoff,
                model.editing_by_user_id == user_id,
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
            note = await self.get_for_user(
                db,
                note_id=note_id,
                user=user,
                tenant_id=tenant_id,
                is_superadmin=is_superadmin,
            )
            if note is None:
                raise NoteNotFoundError("Заметка не найдена")
            raise NoteEditingLockedError("Заметка уже редактируется")

        note = await self.get_for_user(
            db,
            note_id=note_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if note is None:
            raise NoteNotFoundError("Заметка не найдена")

        await db.flush()
        await db.refresh(note)
        return note

    async def release_editing_lock(
        self,
        db: AsyncSession,
        *,
        note_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> NotesModel:
        """Освобождение блокировки владельцем или суперадмином."""
        note = await self.get_for_user(
            db,
            note_id=note_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if note is None:
            raise NoteNotFoundError("Заметка не найдена")

        if (
            not is_superadmin
            and note.editing_by_user_id is not None
            and note.editing_by_user_id != user_id
        ):
            raise NoteEditingLockedError("Блокировка принадлежит другому пользователю")

        note.editing_by_user_id = None
        note.editing_since = None
        await db.flush()
        await db.refresh(note)
        return note

    # ==================================================================
    # СОХРАНЕНИЕ С ВЕРСИЕЙ (Правило №40, часть 5) + контроль доступа
    # ==================================================================
    async def save_with_version(
        self,
        db: AsyncSession,
        *,
        note_id: uuid.UUID,
        obj_in: NoteUpdateSchema,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> NotesModel:
        """Сохранение с проверкой обеих блокировок и контроля доступа."""
        model = self.model

        note = await self.get_for_user(
            db,
            note_id=note_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if note is None:
            raise NoteNotFoundError("Заметка не найдена")

        access_service = AccessService(db)
        note_doc: DocumentProtocol = typing_cast("DocumentProtocol", note)
        access = await access_service.resolve_access(user, note_doc)
        if access.level < 2:
            raise NoteNotFoundError("Заметка не найдена")

        if (
            note.editing_by_user_id is not None
            and note.editing_by_user_id != user_id
            and not is_superadmin
        ):
            now = datetime.now(timezone.utc)
            cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES)
            if note.editing_since is None or note.editing_since > cutoff:
                raise NoteEditingLockedError(
                    "Заметка заблокирована другим пользователем для редактирования"
                )

        if obj_in.section_id is not None and obj_in.section_id != note.section_id:
            section_stmt = select(SectionModel).where(SectionModel.id == obj_in.section_id)
            section = (await db.execute(section_stmt)).scalar_one_or_none()
            if section is None or (
                section.tenant_id is not None
                and section.tenant_id != tenant_id
            ):
                raise SectionNotInTenantError("Раздел недоступен в этой организации")

            if section.section_type == SectionType.PLATFORM and not is_superadmin:
                raise NotePermissionError(
                    "Перемещение документа в раздел «Общий» доступно только Суперадмину"
                )

        values: dict[str, Any] = obj_in.model_dump(exclude_unset=True, exclude={"version"})
        values["version"] = model.version + 1
        values["updated_at"] = func.now()
        values["updated_by_user_id"] = user_id
        values["editing_by_user_id"] = None
        values["editing_since"] = None

        conditions: list[ColumnElement[bool]] = [
            model.id == note_id,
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
            raise NoteVersionConflictError(
                "Заметка изменена другим пользователем. Обновите данные."
            )

        await db.flush()
        await db.refresh(note)
        return note

    # ==================================================================
    # МЯГКОЕ УДАЛЕНИЕ (Правило №40, часть 6) + контроль доступа
    # ==================================================================
    async def mark_deleted(
        self,
        db: AsyncSession,
        *,
        note_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        is_superadmin: bool = False,
    ) -> NotesModel:
        """Мягкое удаление с проверкой блокировки и контроля доступа."""
        note = await self.get_for_user(
            db,
            note_id=note_id,
            user=user,
            tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if note is None:
            raise NoteNotFoundError("Заметка не найдена")

        access_service = AccessService(db)
        note_doc: DocumentProtocol = typing_cast("DocumentProtocol", note)
        access = await access_service.resolve_access(user, note_doc)
        if not access.can_delete:
            raise NoteNotFoundError("Заметка не найдена")

        if (
            note.editing_by_user_id is not None
            and note.editing_by_user_id != user_id
            and not is_superadmin
        ):
            now = datetime.now(timezone.utc)
            cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES)
            if note.editing_since is None or note.editing_since > cutoff:
                raise NoteEditingLockedError(
                    "Заметка заблокирована другим пользователем и не может быть удалена"
                )

        note.deleted_at = datetime.now(timezone.utc)
        note.deleted_by_user_id = user_id
        note.updated_by_user_id = user_id
        note.editing_by_user_id = None
        note.editing_since = None
        note.version = note.version + 1
        await db.flush()
        await db.refresh(note)
        return note


crud_note = CRUDNote(NotesModel)