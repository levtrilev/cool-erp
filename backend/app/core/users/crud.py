"""backend/app/core/users/crud.py"""
import uuid
from typing import Optional

import bcrypt
from sqlalchemy import delete, func, select, text as sql_text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth.models import UserSession
from app.core.crud.base import CRUDBase
from app.core.tenants.models import TenantModel
from app.core.users.models import UserModel
from app.core.users.schemas import UserRegisterSchema, UserUpdateSchema


# Ограничение диагностики ссылок на пользователя: столько ссылок максимум
# проверяется и перечисляется в сообщении о невозможности удаления.
MAX_REPORTED_REFERENCES: int = 20


class CRUDUser(CRUDBase[UserModel, UserRegisterSchema, UserUpdateSchema]):
    # ✅ ПРАВИЛО №40 ч.8.1: CRUD НЕ управляет транзакцией и НЕ пишет аудит.
    #    - Никаких commit()/rollback()/refresh() — только flush().
    #    - Аудит (DataAuditLog / AccessAuditLog) пишется в РОУТЕРЕ через
    #      app/core/audit/service.py, в ТОЙ ЖЕ транзакции, что и бизнес-операция.
    #    - Побочные эффекты (очистка сессий) — в сервисе, в той же транзакции.

    async def get_by_email(self, db: AsyncSession, email: str) -> Optional[UserModel]:
        """Проверка существования пользователя по email."""
        result = await db.execute(select(self.model).where(self.model.email == email))
        return result.scalar_one_or_none()

    async def get_multi_paginated(
        self,
        db: AsyncSession,
        tenant_id: uuid.UUID | None = None,
        skip: int = 0,
        limit: int = 100,
        search: str | None = None,
        search_field: str = "email",    
        user_is_superadmin: bool = False,
        target_tenant_id: uuid.UUID | None = None,
    ) -> tuple[list[UserModel], int]:
        """
        Пагинированный список пользователей (Правило №26).

        - Суперадмин + target_tenant_id=None → все организации
        - Суперадмин + target_tenant_id=UUID → конкретная организация
        - Обычный пользователь → только своя организация (принудительно)

        Сортировка: по имени организации, затем по имени пользователя.
        """
        stmt = select(self.model).join(
            TenantModel, self.model.tenant_id == TenantModel.id
        )
        count_stmt = select(func.count()).select_from(self.model)

        filter_tenant: uuid.UUID | None
        if target_tenant_id:
            # Суперадмин запросил конкретную организацию
            filter_tenant = target_tenant_id
        elif user_is_superadmin:
            # Суперадмин без фильтра — все организации
            filter_tenant = None
        else:
            # Обычный пользователь — только своя организация
            filter_tenant = tenant_id

        if filter_tenant:
            stmt = stmt.where(self.model.tenant_id == filter_tenant)
            count_stmt = count_stmt.where(self.model.tenant_id == filter_tenant)

        if search:
            search_filter = (
                self.model.name.ilike(f"%{search}%")
                | self.model.email.ilike(f"%{search}%")
            )
            stmt = stmt.where(search_filter)
            count_stmt = count_stmt.where(search_filter)

        count_result = await db.execute(count_stmt)
        total = count_result.scalar_one()

        stmt = stmt.order_by(TenantModel.name, self.model.name)
        stmt = stmt.offset(skip).limit(limit)

        result = await db.execute(stmt)
        return list(result.scalars().all()), total

    async def register_new_user(
        self, db: AsyncSession, user_in: UserRegisterSchema
    ) -> UserModel:
        """Регистрация с авто-хешированием пароля.

        ⚠️ ТРАНЗАКЦИЯ: только flush(), НЕ commit()/refresh().
        Транзакцией и аудитом владеет роутер (`register` в router.py):
            crud_user.register_new_user() → flush
            audit_service.log_data_create() → db.add
            db.commit() → db.refresh()
        """
        salt = bcrypt.gensalt()
        hashed_password = bcrypt.hashpw(user_in.password.encode("utf-8"), salt)
        db_obj = self.model(
            name=user_in.name,
            email=user_in.email,
            password=hashed_password.decode("utf-8"),
            tenant_id=user_in.tenant_id,
            is_admin=user_in.is_admin,
            is_superadmin=user_in.is_superadmin,
            role_ids=[],
        )
        db.add(db_obj)
        await db.flush()   # ✅ было: await db.commit(); await db.refresh(db_obj)
        return db_obj

    async def update_user(
        self, db: AsyncSession, db_user: UserModel, user_changes: UserUpdateSchema
    ) -> tuple[UserModel, bool]:
        """Обновление с авто-хешированием пароля.

        ⚠️ ТРАНЗАКЦИЯ: только flush(), НЕ commit()/refresh().
        Транзакцией и аудитом владеет роутер (`update_user` в router.py):
            old_values = {...}                       # diff ДО update
            crud_user.update_user() → flush
            audit_service.log_data_update(old_values, new_values)
            db.commit() → db.refresh()

        ⚠️ ПОБОЧНЫЕ ЭФФЕКТЫ: очистка сессий НЕ выполняется здесь.
        Возвращаем флаг `trigger_logout` — сервис вызывает `clear_user_sessions`
        В ТОЙ ЖЕ транзакции (до commit роутера): при откате сессии восстанавливаются
        вместе с данными пользователя.

        Возвращает: (обновлённый пользователь, флаг «нужно ли разлогинить»).
        """
        update_data = user_changes.model_dump(exclude_unset=True)

        if "password" in update_data and update_data["password"] is not None:
            salt = bcrypt.gensalt()
            hashed_password = bcrypt.hashpw(
                update_data["password"].encode("utf-8"), salt
            )
            update_data["password"] = hashed_password.decode("utf-8")
        else:
            update_data.pop("password", None)

        trigger_logout = False
        critical_fields = ["name", "email", "password"]
        for field in critical_fields:
            if field in update_data and update_data[field] != getattr(db_user, field):
                trigger_logout = True
                break

        # ✅ role_names — производное поле, не должно попадать в diff аудита.
        #    Считаем его здесь, но роутер при вызове log_data_update передаёт
        #    new_values = user_changes.model_dump(exclude_unset=True) — без role_names.
        if "role_ids" in update_data:
            update_data["role_names"] = await self._sync_role_names(
                db, db_user, update_data["role_ids"]
            )

        for field, value in update_data.items():
            setattr(db_user, field, value)

        db.add(db_user)
        await db.flush()  

        return db_user, trigger_logout

    async def remove(self, db: AsyncSession, id: uuid.UUID) -> UserModel | None:
        """Удаление пользователя из БД.

        ⚠️ ТРАНЗАКЦИЯ: только flush(), НЕ commit().
        Транзакцией и аудитом владеет роутер (`delete_user` в router.py):
            crud_user.remove() → flush
            audit_service.log_data_delete_snapshot() → db.add
            db.commit()

        ⚠️ Сессии пользователя удаляются ORM-каскадом (UserModel.sessions,
        cascade="all, delete-orphan") — отдельный вызов clear_user_sessions не нужен.
        """
        user = await super().remove(db, id=id)   # ✅ CRUDBase.remove делает flush, не commit
        return user

    async def clear_user_sessions(self, db: AsyncSession, user_id: uuid.UUID) -> None:
        """Удаляет все сессии пользователя из таблицы user_sessions.

        ⚠️ ТРАНЗАКЦИЯ: только flush() — commit выполняет вызывающая сторона
        (сервис/роутер) в транзакции бизнес-операции (Правило №40).
        При откате транзакции сессии восстанавливаются вместе с данными.
        """
        await db.execute(
            delete(UserSession).where(UserSession.user_id == user_id)
        )
        await db.flush()

    async def find_blocking_references(
        self,
        db: AsyncSession,
        user_id: uuid.UUID,
        limit: int = MAX_REPORTED_REFERENCES,
    ) -> list[str]:
        """Список «таблица (колонка)» с записями, ссылающимися на пользователя
        и блокирующими его удаление: FK на public.users без ON DELETE
        CASCADE / SET NULL (сессии и preferences каскадятся и не считаются).

        Источник истины — каталог pg_constraint: список future-proof, новые
        модули с FK на users автоматически попадут в диагностику.

        Проверка прерывается, как только накоплено `limit` ссылок — сообщение
        остаётся читаемым, а проверка не растёт с числом док-таблиц.

        ✅ чистое чтение (каталог + проверка строк) — без flush/commit.
        """
        fk_stmt = sql_text(
            """
            SELECT tn.nspname AS schema_name,
                   c.relname  AS table_name,
                   a.attname  AS column_name
            FROM pg_constraint pc
            JOIN pg_class c ON c.oid = pc.conrelid
            JOIN pg_namespace tn ON tn.oid = c.relnamespace
            JOIN pg_attribute a
              ON a.attrelid = pc.conrelid AND a.attnum = ANY(pc.conkey)
            WHERE pc.confrelid = 'public.users'::regclass
              AND pc.contype = 'f'
              AND pc.confdeltype IN ('a', 'r')
            ORDER BY c.relname, a.attname
            """
        )
        result = await db.execute(fk_stmt)

        refs: list[str] = []
        for row in result.all():
            if len(refs) >= limit:
                break
            check_stmt = sql_text(
                f'SELECT 1 FROM "{row.schema_name}"."{row.table_name}" '
                f'WHERE "{row.column_name}" = :uid LIMIT 1'
            )
            exists = (await db.execute(check_stmt, {"uid": user_id})).first()
            if exists is not None:
                refs.append(f"{row.table_name} ({row.column_name})")
        return refs

    async def _sync_role_names(
        self,
        db: AsyncSession,
        user: UserModel,
        role_ids: list[uuid.UUID] | None,
    ) -> list[str] | None:
        """Синхронизирует role_names на основе role_ids.

        ✅ чистое чтение (SELECT по ролям) — без commit/flush, к аудиту не относится.
        """
        if not role_ids:
            return None
        from app.core.roles.models import RoleModel

        stmt = select(RoleModel).where(RoleModel.id.in_(role_ids))
        result = await db.execute(stmt)
        roles = result.scalars().all()

        role_map = {r.id: r.name for r in roles}
        return [role_map.get(rid, "Неизвестная роль") for rid in role_ids]


# Экспортируем синглтон
crud_user = CRUDUser(UserModel)