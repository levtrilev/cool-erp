"""Smoke: реплика-CRUD модули импортируются.

Регрессионный страж бага, при котором импорты из несуществующего
пакета `replica/` маскировались reportMissingImports: false
(77 diagnostics pyright в goods_replica/crud.py и warehouses_replica/crud.py).
"""
from app.modules.inventory.goods_replica.crud import (
    CRUDInvSalesGoodsReplica,
    crud_sales_goods_replica,
)
from app.modules.sales.warehouses_replica.crud import (
    CRUDSalesInvWarehousesReplica,
    crud_sales_inv_warehouses_replica,
)


def test_goods_replica_crud_importable() -> None:
    assert isinstance(crud_sales_goods_replica, CRUDInvSalesGoodsReplica)


def test_warehouses_replica_crud_importable() -> None:
    assert isinstance(crud_sales_inv_warehouses_replica, CRUDSalesInvWarehousesReplica)
