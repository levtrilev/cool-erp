// frontend/src/modules/inventory/warehouses/warehouses.constants.ts
import { WarehouseSortField } from "@/api/generated/coolERP.schemas";
import type { ColumnDef, ColumnStates } from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";

export const COLUMNS = [
  { id: "name", initialWidth: 180, minWidth: 120 },
  { id: "description", initialWidth: 200, minWidth: 100 },
  { id: "section_name", initialWidth: 160, minWidth: 100 },
  { id: "author_name", initialWidth: 150, minWidth: 100 },
  { id: "updated_at", initialWidth: 140, minWidth: 100 },
  { id: "actions", initialWidth: 80, minWidth: 60 },
] as const;

export const SORT_FILTER_COLUMNS = [
  { id: WarehouseSortField.name, label: "Название", type: "string" },
  { id: WarehouseSortField.description, label: "Описание", type: "string" },
  { id: WarehouseSortField.section_name, label: "Раздел", type: "string" },
  { id: WarehouseSortField.author_name, label: "Автор", type: "string" },
  { id: WarehouseSortField.updated_at, label: "Обновлено", type: "date" },
] as const satisfies readonly ColumnDef[];

export type ColumnId = (typeof SORT_FILTER_COLUMNS)[number]["id"];
export type TableColumnId = (typeof COLUMNS)[number]["id"];

export const SORT_FIELD_BY_COLUMN: Record<string, WarehouseSortField> = {
  name: WarehouseSortField.name,
  description: WarehouseSortField.description,
  section_name: WarehouseSortField.section_name,
  author_name: WarehouseSortField.author_name,
  updated_at: WarehouseSortField.updated_at,
};

export const buildInitialColumnStates = (): ColumnStates<ColumnId> =>
  Object.fromEntries(
    SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
  ) as ColumnStates<ColumnId>;