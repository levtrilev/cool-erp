import asyncio
import logging
from contextlib import asynccontextmanager

import bcrypt
from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

# Импорт обработчиков репликации для регистрации
from app.modules import (
    register_all_backfill_providers,
    register_all_replication_handlers,
)

from app.core.events.handlers import (
    HANDLER_CATALOG,
    get_last_sync_report,
    sync_registry,
)
from app.core.events.models import CoreReplicationSubscriptionModel
from app.core.events.replicator import replicator
from app.core.events.router import router as replication_router
import app.core.user_preferences.models  # pyright: ignore[reportUnusedImport]  # side-effect: регистрация модели

# Импорт модулей с обработчиками для регистрации
# import app.operations.replica.handlers  # noqa: F401
# import app.sales.replica.handlers       # noqa: F401
# import app.business_partners.replica.handlers  # noqa: F401

# ✅ ЭТО ДОЛЖНО БЫТЬ В САМОМ ВЕРХУ, до создания app
# import app.core - это запустит __init__.py и импортирует все модели
import app.core  # pyright: ignore[reportUnusedImport]  # side-effect: регистрация моделей ядра в SQLAlchemy Base (мапперы relationship)
from app.core.auth.router import router as auth_router
from app.core.audit.router import router as audit_router
from app.core.config import settings
from app.core.database import async_session
from app.core.doctypes.router import router as doctype_router
from app.core.permissions.router import router as permission_router
from app.core.roles.router import router as role_router
from app.core.sections.router import router as section_router
from app.core.tenants.router import router as tenant_router
from app.core.users.models import UserModel
from app.core.users.router import router as user_router
from app.core.domains.router import router as domain_router
from app.core.notes.router import router as notes_router
from app.modules.inventory.warehouses.router import router as warehouses_router
from app.modules.sales.goods.router import router as goods_router
from app.modules.business_partners.companies.router import router as companies_router
from app.modules.sales.regions.router import router as regions_router
from app.modules.business_partners.regions_replica.router import (
    router as bp_regions_replica_router,
)
from app.modules.sales.orders.router import router as sales_orders_router
from app.core.events.replicator import replicator
from app.core.currencies.router import router as currencies_router
from app.core.user_preferences.router import router as user_preferences_router
from app.modules.sales.item_types.router import router as sales_item_types_router

register_all_replication_handlers()
register_all_backfill_providers()

logger = logging.getLogger(__name__)


async def _sync_replication_registry() -> None:
    """Синхронизация реестра обработчиков с активными подписками при старте.

    Fail-open (защита перехода): если таблица подписок пуста или недоступна
    (миграция не применена), регистрируется полный каталог обработчиков,
    пишется CRITICAL-лог и выставляется признак configuration_error
    (используется API-сводкой этапа 4).
    """
    try:
        async with async_session() as db:
            rows = (
                await db.execute(select(CoreReplicationSubscriptionModel))
            ).scalars().all()
    except Exception:
        logger.critical(
            "Не удалось прочитать core_replication_subscriptions — fail-open: "
            "зарегистрирован полный каталог обработчиков. Проверьте, что "
            "применена миграция alterDDL_replication_admin.sql"
        )
        sync_registry(set(HANDLER_CATALOG))
        report = get_last_sync_report()
        if report is not None:
            report.configuration_error = True
        return

    if not rows:
        logger.critical(
            "Таблица core_replication_subscriptions пуста — fail-open: "
            "зарегистрирован полный каталог обработчиков. Примените seed из "
            "alterDDL_replication_admin.sql"
        )
        sync_registry(set(HANDLER_CATALOG))
        report = get_last_sync_report()
        if report is not None:
            report.configuration_error = True
        return

    active_pairs = {
        (row.target_domain, row.aggregate_type) for row in rows if row.is_active
    }
    report = sync_registry(active_pairs)
    logger.info(
        "Реестр репликации синхронизирован: зарегистрировано=%d, снято=%d, "
        "без обработчика=%d, неактивных обработчиков=%d",
        len(report.registered),
        len(report.unregistered),
        len(report.missing_handlers),
        len(report.inactive_handlers),
    )

# ==========================================
#  LIFESPAN (Жизненный цикл)
# ==========================================
@asynccontextmanager
async def lifespan(app: FastAPI):
    # Код выполняется строго ПРИ СТАРТЕ сервера
    await _sync_replication_registry()

    async with async_session() as session:
        result = await session.execute(
            select(UserModel).where(UserModel.email == "superadmin@yandex.ru")
        )
        if not result.scalar_one_or_none():
            salt = bcrypt.gensalt()
            hashed_admin_pass = bcrypt.hashpw(
                settings.SUPERADMIN_PASSWORD.encode("utf-8"), salt
            )

            admin_user = UserModel(
                name="superadmin@yandex.ru",
                email="superadmin@yandex.ru",
                password=hashed_admin_pass.decode("utf-8"),
                is_admin=True,
                is_superadmin=True,
                tenant_id=settings.SUPERADMIN_TENANT_ID,
                role_ids=[],
            )
            session.add(admin_user)
            await session.commit()
            print(
                "🚀 СуперАдминистратор по умолчанию успешно проверен/создан в PostgreSQL."
            )

    replicator_task = asyncio.create_task(replicator.run())

    # yield  # В этой точке приложение запускается и начинает слушать запросы
    try:
        yield
    finally:
        replicator_task.cancel()
        try:
            await replicator_task
        except asyncio.CancelledError:
            pass
    # Код выполняется строго ПРИ ОСТАНОВКЕ сервера
    print("🛑 Сервер останавливается. Очистка ресурсов...")


app = FastAPI(
    title="coolERP",
    lifespan=lifespan,
)
# print("!!! УСПЕХ: FastAPI инициализирован с openapi_version=3.0.3 !!!")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:8000",
        "http://localhost:8000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"], 
)


# ==========================================
# РЕГИСТРАЦИЯ РОУТЕРОВ
# Версия API задаётся ТОЛЬКО здесь через prefix.
# Домены (core/user, inventory/product и т.д.)
# НЕ знают о версиях.
# При создании v2: добавить router_v2.py в домене,
# неизменившиеся роутеры переиспользовать из v1.
# ==========================================

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(user_preferences_router)
api_router.include_router(tenant_router)
api_router.include_router(auth_router)
api_router.include_router(audit_router)
api_router.include_router(user_router)
api_router.include_router(section_router)
api_router.include_router(role_router)
api_router.include_router(permission_router)
api_router.include_router(domain_router)
api_router.include_router(doctype_router)
api_router.include_router(notes_router)
api_router.include_router(warehouses_router)
api_router.include_router(goods_router)
api_router.include_router(companies_router)
api_router.include_router(regions_router)
api_router.include_router(bp_regions_replica_router)
api_router.include_router(sales_orders_router)
api_router.include_router(currencies_router)
api_router.include_router(sales_item_types_router)
api_router.include_router(replication_router)

app.include_router(api_router)

