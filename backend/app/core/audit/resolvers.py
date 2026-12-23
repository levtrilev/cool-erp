# backend/app/core/audit/resolvers.py
import uuid
from collections.abc import Sequence
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.users.models import UserModel
from app.core.sections.models import SectionModel
from app.core.tenants.models import TenantModel
from app.core.currencies.models import CurrencyModel
from app.core.roles.models import RoleModel
from app.modules.sales.item_types.models import SalesItemTypeModel
from app.modules.business_partners.companies.models import BpCompanyModel
from app.modules.sales.goods.models import SalesGoodsModel
from app.modules.sales.regions.models import SalesRegionModel
from app.core.domains.models import DomainModel


async def get_roles_string(db: AsyncSession, role_ids: Sequence[uuid.UUID]) -> str | None:
    if not role_ids:
        return None
    stmt = select(RoleModel.name).where(RoleModel.id.in_(role_ids))
    result = await db.execute(stmt)
    names = [name for name, in result.all()]
    return ", ".join(names) if names else None


async def get_region_string(db: AsyncSession, region_id: uuid.UUID) -> str | None:
    stmt = select(SalesRegionModel.name).where(SalesRegionModel.id == region_id)
    result = await db.execute(stmt)
    name = result.scalar_one_or_none()
    return name or str(region_id)


async def get_goods_string(db: AsyncSession, goods_id: uuid.UUID) -> str:
    stmt = select(SalesGoodsModel.name).where(SalesGoodsModel.id == goods_id)
    result = await db.execute(stmt)
    name = result.scalar_one_or_none()
    return name or str(goods_id)


async def get_company_string(db: AsyncSession, company_id: uuid.UUID) -> str | None:
    stmt = select(BpCompanyModel.name).where(BpCompanyModel.id == company_id)
    result = await db.execute(stmt)
    name = result.scalar_one_or_none()
    return name or str(company_id)


async def get_currency_string(db: AsyncSession, currency_id: uuid.UUID) -> str | None:
    stmt = select(CurrencyModel.name).where(CurrencyModel.id == currency_id)
    result = await db.execute(stmt)
    name = result.scalar_one_or_none()
    return name or str(currency_id)


async def get_users_string(db: AsyncSession, user_ids: list[uuid.UUID]) -> str | None:
    if not user_ids:
        return None
    stmt = select(UserModel.email).where(UserModel.id.in_(user_ids))
    result = await db.execute(stmt)
    emails = [email for email, in result.all()]
    return ", ".join(emails) if emails else None


async def get_sections_string(db: AsyncSession, section_ids: list[uuid.UUID]) -> str | None:
    if not section_ids:
        return None
    stmt = select(SectionModel.name).where(SectionModel.id.in_(section_ids))
    result = await db.execute(stmt)
    names = [name for name, in result.all()]
    return ", ".join(names) if names else None


async def get_tenant_string(db: AsyncSession, tenant_id: uuid.UUID) -> str | None:
    stmt = select(TenantModel.name).where(TenantModel.id == tenant_id)
    result = await db.execute(stmt)
    name = result.scalar_one_or_none()
    return name or str(tenant_id)


async def get_item_type_string(db: AsyncSession, item_type_id: uuid.UUID) -> str | None:
    stmt = select(SalesItemTypeModel.name).where(SalesItemTypeModel.id == item_type_id)
    result = await db.execute(stmt)
    name = result.scalar_one_or_none()
    return name or str(item_type_id)


async def get_domain_string(db: AsyncSession, domain_id: uuid.UUID) -> str | None:
    stmt = select(DomainModel.name).where(DomainModel.id == domain_id)
    result = await db.execute(stmt)
    name = result.scalar_one_or_none()
    return name or str(domain_id)


async def get_tenants_string(db: AsyncSession, tenant_ids: list[uuid.UUID]) -> str | None:
    """Возвращает список названий организаций через запятую."""
    if not tenant_ids:
        return None
    stmt = select(TenantModel.name).where(TenantModel.id.in_(tenant_ids))
    result = await db.execute(stmt)
    names = [name for name, in result.all()]
    return ", ".join(names) if names else None