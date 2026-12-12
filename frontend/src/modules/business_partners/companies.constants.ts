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
];

export const SORT_FILTER_COLUMNS: ColumnDef[] = [
  { id: "name", label: "Название", type: "string" },
  { id: "inn", label: "ИНН", type: "string" },
  { id: "section_name", label: "Раздел", type: "string" },
  { id: "region_name", label: "Регион", type: "string" },
  { id: "phone", label: "Телефон", type: "string" },
  { id: "is_customer", label: "Клиент", type: "string" },
  { id: "is_supplier", label: "Поставщик", type: "string" },
  { id: "updated_at", label: "Обновлено", type: "date" },
];


export const buildInitialColumnStates = (): ColumnStates =>
  Object.fromEntries(
    SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
  );