"""CRUD для чтения реплики складов в домене sales.

Реплика складов приходит из домена inventory через механизм
core_outbox → core_replication_tasks → handlers.py.

⚠️ Методы записи отсутствуют намеренно:
   единственным источником записи в реплику является репликатор.
   Прямая запись из сервиса sales нарушила бы целостность репликации.

⚠️ Класс не наследует CRUDBase:
   - PK реплики — warehouse_id (не id);
   - нет CreateSchema / UpdateSchema;
   - нет операций create / update / delete.
   Это read-only проекция чужой мастер-таблицы.

✅ Видимость записей реплики фильтруется через
AccessService.build_replica_access_filter (ТЗ §8.2, §3.1.2.1).
"""
import uuid

from sqlalchemy import Select, func, select
from sqlalchemy.sql.elements import ColumnElement
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.access.service import AccessService
from app.core.access.schemas import UserProtocol
from app.modules.sales.warehouses_replica.models import SalesInvWarehousesReplicaModel
from app.modules.sales.warehouses_replica.schemas import (
    SalesInvWarehousesReferenceItemSchema,
)


class CRUDSalesInvWarehousesReplica:
    """Read-only CRUD для реплики складов из домена inventory."""

    def __init__(self) -> None:
        self.model: type[SalesInvWarehousesReplicaModel] = (
            SalesInvWarehousesReplicaModel
        )

    async def get_multi(
        self,
        db: AsyncSession,
        *,
        user: UserProtocol,
        skip: int = 0,
        limit: int = 100,
        search: str | None = None,
    ) -> tuple[list[SalesInvWarehousesReplicaModel], int]:
        """
        Список реплик складов с фильтрацией через AccessService.

        ✅ Использует build_replica_access_filter с doctype="inv_warehouses"
        (код типа оригинальной мастер-сущности в домене inventory).

        Фильтрация выполняет ТЗ §8.2 на уровне SQL:
        - Кросс-организационная видимость для раздела «Общий» (§3.1.2.1)
        - Фильтрация по ролям и permissions (§3.2, §3.4)
        - Тег-проверка (§6)

        Дополнительно фильтрует is_deleted = false
        (мягкое удаление реплики).
        """
        model: type[SalesInvWarehousesReplicaModel] = self.model

        # ✅ Делегируем построение фильтра в AccessService
        access_service = AccessService(db)
        access_filter: ColumnElement[bool] | None = (
            await access_service.build_replica_access_filter(
                user,
                model,
                doctype="inv_warehouses",  # Код типа оригинала
            )
        )

        # Если фильтр None — у пользователя нет доступа ни к одной реплике
        if access_filter is None:
            return [], 0

        stmt: Select[tuple[SalesInvWarehousesReplicaModel]] = (
            select(model)
            .where(
                model.is_deleted.is_(False),  # Мягкое удаление реплики
                access_filter,                 # Фильтр доступа из AccessService
            )
        )
        count_stmt = (
            select(func.count())
            .select_from(model)
            .where(
                model.is_deleted.is_(False),
                access_filter,
            )
        )

        # Поиск по бизнес-полям
        if search:
            pattern: str = f"%{search}%"
            search_filter = model.name.ilike(pattern)
            stmt = stmt.where(search_filter)
            count_stmt = count_stmt.where(search_filter)

        total: int = (await db.execute(count_stmt)).scalar_one() or 0
        stmt = stmt.order_by(model.name.asc()).offset(skip).limit(limit)
        items: list[SalesInvWarehousesReplicaModel] = list(
            (await db.execute(stmt)).scalars().all()
        )
        return items, total

    async def get_by_id(
        self,
        db: AsyncSession,
        *,
        warehouse_id: uuid.UUID,
        user: UserProtocol,
    ) -> SalesInvWarehousesReplicaModel | None:
        """
        Получение реплики склада по ID оригинала с проверкой доступа.

        ⚠️ Ищем по warehouse_id (PK реплики), а не по id.

        ✅ Доступ проверяется через AccessService.build_replica_access_filter():
        реплика не является документом домена, поэтому doctype оригинала
        ("inv_warehouses") передаётся явно; контракт модели — ReplicaClassProtocol.
        """
        model: type[SalesInvWarehousesReplicaModel] = self.model

        # Строим фильтр доступа
        access_service = AccessService(db)
        access_filter: ColumnElement[bool] | None = (
            await access_service.build_replica_access_filter(
                user,
                model,
                doctype="inv_warehouses",
            )
        )

        if access_filter is None:
            return None

        stmt: Select[tuple[SalesInvWarehousesReplicaModel]] = (
            select(model).where(
                model.warehouse_id == warehouse_id,
                model.is_deleted.is_(False),
                access_filter,
            )
        )

        result = await db.execute(stmt)
        return result.scalar_one_or_none()

    async def get_reference_items(
        self,
        db: AsyncSession,
        *,
        user: UserProtocol,
    ) -> list[SalesInvWarehousesReferenceItemSchema]:
        """
        Все активные реплики складов в формате ReferenceItem.

        Используется для заполнения ReferenceSelect во вкладках
        документов домена sales (например, выбор склада для отгрузки).

        ✅ Видимость ограничена тем же фильтром доступа, что и get_multi.

        ⚠️ warehouse_id приводится к str в поле id —
        это формат, который ожидает универсальный справочник фронтенда.
        """
        items, _ = await self.get_multi(
            db,
            user=user,
            skip=0,
            limit=1000,
            search=None,
        )

        return [
            SalesInvWarehousesReferenceItemSchema(
                id=str(replica.warehouse_id),
                name=replica.name,
            )
            for replica in items
        ]


# ✅ Единый экземпляр, как в остальных CRUD модуля
crud_sales_inv_warehouses_replica = CRUDSalesInvWarehousesReplica()
