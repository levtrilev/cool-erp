"""CRUD для чтения реплик товаров в домене inventory.

Реплика доступна ТОЛЬКО для чтения.
Запись выполняется исключительно репликатором через handlers.py
(методы записи отсутствуют намеренно).

✅ Видимость записей реплики фильтруется через
AccessService.build_replica_access_filter (ТЗ §8.2, §3.1.2.1).
"""
import uuid

from sqlalchemy import Select, func, select
from sqlalchemy.sql.elements import ColumnElement
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.access.service import AccessService
from app.core.access.schemas import UserProtocol
from app.modules.inventory.goods_replica.models import InvSalesGoodsReplicaModel


class CRUDInvSalesGoodsReplica:
    """Read-only CRUD для реплик товаров из домена sales."""

    def __init__(self) -> None:
        self.model: type[InvSalesGoodsReplicaModel] = InvSalesGoodsReplicaModel

    async def get_multi(
        self,
        db: AsyncSession,
        *,
        user: UserProtocol,
        skip: int = 0,
        limit: int = 100,
        search: str | None = None,
    ) -> tuple[list[InvSalesGoodsReplicaModel], int]:
        """
        Список реплик товаров с фильтрацией через AccessService.

        ✅ Использует build_replica_access_filter с doctype="sales_goods"
        (код типа оригинальной мастер-сущности в домене sales).

        Фильтрация выполняет ТЗ §8.2 на уровне SQL:
        - Кросс-организационная видимость для раздела «Общий» (§3.1.2.1)
        - Фильтрация по ролям и permissions (§3.2, §3.4)
        - Тег-проверка (§6)

        Дополнительно фильтрует is_deleted = false
        (мягкое удаление реплики).
        """
        model: type[InvSalesGoodsReplicaModel] = self.model

        # ✅ Делегируем построение фильтра в AccessService
        access_service = AccessService(db)
        access_filter: ColumnElement[bool] | None = (
            await access_service.build_replica_access_filter(
                user,
                model,
                doctype="sales_goods",  # Код типа оригинала
            )
        )

        # Если фильтр None — у пользователя нет доступа ни к одной реплике
        if access_filter is None:
            return [], 0

        stmt: Select[tuple[InvSalesGoodsReplicaModel]] = (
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
        items: list[InvSalesGoodsReplicaModel] = list(
            (await db.execute(stmt)).scalars().all()
        )
        return items, total

    async def get_by_id(
        self,
        db: AsyncSession,
        *,
        goods_id: uuid.UUID,
        user: UserProtocol,
    ) -> InvSalesGoodsReplicaModel | None:
        """
        Получение реплики товара по ID оригинала с проверкой доступа.

        ✅ Доступ проверяется через AccessService.build_replica_access_filter():
        реплика не является документом домена, поэтому doctype оригинала
        ("sales_goods") передаётся явно; контракт модели — ReplicaClassProtocol.
        """
        model: type[InvSalesGoodsReplicaModel] = self.model

        # Строим фильтр доступа
        access_service = AccessService(db)
        access_filter: ColumnElement[bool] | None = (
            await access_service.build_replica_access_filter(
                user,
                model,
                doctype="sales_goods",
            )
        )

        if access_filter is None:
            return None

        stmt: Select[tuple[InvSalesGoodsReplicaModel]] = (
            select(model).where(
                model.goods_id == goods_id,
                model.is_deleted.is_(False),
                access_filter,
            )
        )

        result = await db.execute(stmt)
        return result.scalar_one_or_none()


crud_sales_goods_replica = CRUDInvSalesGoodsReplica()
