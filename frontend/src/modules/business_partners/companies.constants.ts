// frontend/src/modules/business_partners/companies.constants.ts
import { BpCompanySortField } from "@/api/generated/coolERP.schemas";
import type { ColumnDef, ColumnStates } from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";

export const COLUMNS = [
  { id: "name", initialWidth: 220, minWidth: 140 },
  { id: "inn", initialWidth: 120, minWidth: 100 },
  { id: "section_name", initialWidth: 140, minWidth: 100 },
  { id: "region_name", initialWidth: 140, minWidth: 100 },
  { id: "phone", initialWidth: 130, minWidth: 110 },
  { id: "is_customer", initialWidth: 80, minWidth: 70 },
  { id: "is_supplier", initialWidth: 100, minWidth: 80 },
  { id: "updated_at", initialWidth: 140, minWidth: 110 },
  { id: "actions", initialWidth: 80, minWidth: 60 },
] as const;

export const SORT_FILTER_COLUMNS = [
  { id: BpCompanySortField.name, label: "Название", type: "string" },
  { id: BpCompanySortField.inn, label: "ИНН", type: "string" },
  { id: BpCompanySortField.section_name, label: "Раздел", type: "string" },
  { id: BpCompanySortField.region_name, label: "Регион", type: "string" },
  { id: BpCompanySortField.phone, label: "Телефон", type: "string" },
  { id: BpCompanySortField.is_customer, label: "Клиент", type: "string" },
  { id: BpCompanySortField.is_supplier, label: "Поставщик", type: "string" },
  { id: BpCompanySortField.updated_at, label: "Обновлено", type: "date" },
] as const satisfies readonly ColumnDef[];

export type ColumnId = (typeof SORT_FILTER_COLUMNS)[number]["id"];
export type TableColumnId = (typeof COLUMNS)[number]["id"];

export const SORT_FIELD_BY_COLUMN: Record<string, BpCompanySortField> = {
  name: BpCompanySortField.name,
  inn: BpCompanySortField.inn,
  section_name: BpCompanySortField.section_name,
  region_name: BpCompanySortField.region_name,
  phone: BpCompanySortField.phone,
  is_customer: BpCompanySortField.is_customer,
  is_supplier: BpCompanySortField.is_supplier,
  updated_at: BpCompanySortField.updated_at,
};

export const buildInitialColumnStates = (): ColumnStates<ColumnId> =>
  Object.fromEntries(
    SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
  ) as ColumnStates<ColumnId>;