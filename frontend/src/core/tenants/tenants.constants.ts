// frontend/src/core/tenants/tenants.constants.ts
import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import { TenantSortField } from "@/api/generated/coolERP.schemas";

export const SORT_FILTER_COLUMNS: ColumnDef[] = [
  { id: "name", label: "Название", type: "string" },
  { id: "description", label: "Описание", type: "string" },
  {
    id: "active",
    label: "Статус",
    type: "select",
    options: [
      { value: "active", label: "Активна" },
      { value: "inactive", label: "Неактивна" },
    ],
  },
];

// ✅ Ключи совпадают с тем, что сгенерировал Orval
export const SORT_FIELD_BY_COLUMN: Record<string, TenantSortField> = {
  name: TenantSortField.name,
  description: TenantSortField.description,
  active: TenantSortField.active,
};

export const COLUMNS = [
  { id: "name", initialWidth: 240, minWidth: 160 },
  { id: "description", initialWidth: 320, minWidth: 180 },
  { id: "active", initialWidth: 140, minWidth: 100 },
  { id: "actions", initialWidth: 100, minWidth: 80 },
];

export const buildInitialColumnStates = (): ColumnStates =>
  Object.fromEntries(
    SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
  );