"""Чистые unit-тесты маппинга _access_view во всех 7 модулях.

Рефакторинг DocumentAccessView мигрировал ≈31 точку вызова по 9 модулям;
в каждом приватный хелпер _access_view(model) -> DocumentAccessView.
Здесь проверяется поштучно, что маппинг не путает поля и передаёт
doctype как имя таблицы модели. БД не требуется: модели конструируются
с сентинельными значениями (FK проверяются только при flush).
"""

import uuid

import pytest

from app.core.access.schemas import DocumentAccessView
from app.core.notes.crud import _access_view as notes_access_view
from app.core.notes.models import NotesModel
from app.modules.business_partners.companies.crud import (
    _access_view as companies_access_view,
)
from app.modules.business_partners.companies.models import BpCompanyModel
from app.modules.inventory.warehouses.crud import (
    _access_view as warehouses_access_view,
)
from app.modules.inventory.warehouses.models import InvWarehouseModel
from app.modules.sales.goods.crud import _access_view as goods_access_view
from app.modules.sales.goods.models import SalesGoodsModel
from app.modules.sales.item_types.crud import (
    _access_view as item_types_access_view,
)
from app.modules.sales.item_types.models import SalesItemTypeModel
from app.modules.sales.orders.crud import _access_view as orders_access_view
from app.modules.sales.orders.models import SalesOrderModel
from app.modules.sales.regions.crud import _access_view as regions_access_view
from app.modules.sales.regions.models import SalesRegionModel

# (модель, хелпер, ожидаемый doctype = имя таблицы)
MODULES: list[tuple[type, object, str]] = [
    (SalesGoodsModel, goods_access_view, "sales_goods"),
    (BpCompanyModel, companies_access_view, "bp_companies"),
    (NotesModel, notes_access_view, "notes"),
    (InvWarehouseModel, warehouses_access_view, "inv_warehouses"),
    (SalesRegionModel, regions_access_view, "sales_regions"),
    (SalesOrderModel, orders_access_view, "sales_orders"),
    (SalesItemTypeModel, item_types_access_view, "sales_item_types"),
]

MODULE_IDS = [doctype for _, _, doctype in MODULES]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "model_class, helper, doctype", MODULES, ids=MODULE_IDS
)
async def test_access_view_maps_all_fields(
    model_class: type, helper: object, doctype: str
) -> None:
    """Каждое поле view берётся из одноимённого атрибута модели; doctype = __tablename__."""
    doc_id = uuid.uuid4()
    tenant_id = uuid.uuid4()
    section_id = uuid.uuid4()
    author_id = uuid.uuid4()

    doc = model_class(
        id=doc_id,
        tenant_id=tenant_id,
        section_id=section_id,
        author_id=author_id,
        or_tags=["red"],
        and_tags=["urgent"],
    )
    view = helper(doc)  # type: ignore[operator]

    assert view == DocumentAccessView(
        id=doc_id,
        tenant_id=tenant_id,
        section_id=section_id,
        author_id=author_id,
        or_tags=["red"],
        and_tags=["urgent"],
        doctype=doctype,
    )


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "model_class, helper, doctype", MODULES, ids=MODULE_IDS
)
async def test_access_view_unsaved_document(
    model_class: type, helper: object, doctype: str
) -> None:
    """Несохранённая модель (id=None) маппится в view с id=None — сценарий create()."""
    doc = model_class(
        tenant_id=uuid.uuid4(),
        section_id=uuid.uuid4(),
        author_id=uuid.uuid4(),
        or_tags=None,
        and_tags=None,
    )
    view = helper(doc)  # type: ignore[operator]

    assert view.id is None
    assert view.doctype == doctype
    assert view.tenant_id == doc.tenant_id
    assert view.or_tags is None
    assert view.and_tags is None