# app/modules/__init__.py

def register_all_replication_handlers() -> None:
    """Явная регистрация всех обработчиков репликации при старте."""
    # Домен business_partners: реплика регионов из sales
    import app.modules.business_partners.regions_replica.handlers  # pyright: ignore[reportUnusedImport]  # side-effect: регистрация обработчиков

    # Домен sales: реплика складов из inventory (когда появится)
    import app.modules.sales.warehouses_replica.handlers  # pyright: ignore[reportUnusedImport]  # side-effect: регистрация обработчиков

    # Домен inventory: реплика товаров из sales (когда появится)
    import app.modules.inventory.goods_replica.handlers  # pyright: ignore[reportUnusedImport]  # side-effect: регистрация обработчиков

    # Домен inventory: реплика типов номенклатуры из sales
    import app.modules.inventory.item_types_replica.handlers  # pyright: ignore[reportUnusedImport]  # side-effect: регистрация обработчиков


def register_all_backfill_providers() -> None:
    """Явная регистрация всех провайдеров догона репликации при старте."""
    # Домен sales: догон товаров (sales_goods → inventory)
    import app.modules.sales.goods.backfill  # pyright: ignore[reportUnusedImport]  # side-effect: регистрация провайдера

    # Домен sales: догон регионов (sales_regions → business_partners)
    import app.modules.sales.regions.backfill  # pyright: ignore[reportUnusedImport]  # side-effect: регистрация провайдера

    # Домен inventory: догон складов (inv_warehouses → sales)
    import app.modules.inventory.warehouses.backfill  # pyright: ignore[reportUnusedImport]  # side-effect: регистрация провайдера

    # Домен sales: догон типов номенклатуры (sales_item_types → inventory)
    import app.modules.sales.item_types.backfill  # pyright: ignore[reportUnusedImport]  # side-effect: регистрация провайдера


