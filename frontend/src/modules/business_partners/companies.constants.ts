// frontend/src/modules/business_partners/companies/companies.constants.ts
import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";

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
  { id: "name", label: "Название", type: "string" },
  { id: "inn", label: "ИНН", type: "string" },
  { id: "section_name", label: "Раздел", type: "string" },
  { id: "region_name", label: "Регион", type: "string" },
  { id: "phone", label: "Телефон", type: "string" },
  { id: "is_customer", label: "Клиент", type: "string" },
  { id: "is_supplier", label: "Поставщик", type: "string" },
  { id: "updated_at", label: "Обновлено", type: "date" },
] as const satisfies readonly ColumnDef[];

export type ColumnId = (typeof SORT_FILTER_COLUMNS)[number]["id"];
export type TableColumnId = (typeof COLUMNS)[number]["id"];

export const SORT_FIELD_BY_COLUMN: Record<string, string> = {
  name: "name",
  inn: "inn",
  section_name: "section_name",
  region_name: "region_name",
  phone: "phone",
  is_customer: "is_customer",
  is_supplier: "is_supplier",
  updated_at: "updated_at",
};

export const buildInitialColumnStates = (): ColumnStates<ColumnId> =>
  Object.fromEntries(
    SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
  ) as ColumnStates<ColumnId>;