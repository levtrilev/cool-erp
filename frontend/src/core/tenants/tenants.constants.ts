// frontend/src/core/tenants/tenants.constants.ts
import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import { TenantSortField } from "@/api/generated/coolERP.schemas";

/**
 * ✅ as const — id выводятся как literal → TableColumnId (гайд п.9).
 * ✅ Осознанно: колонка «Действия» не ресайзится (последняя, фиксированная ширина).
 */
export const COLUMNS = [
  { id: "name", initialWidth: 240, minWidth: 160 },
  { id: "description", initialWidth: 320, minWidth: 180 },
  { id: "active", initialWidth: 140, minWidth: 100 },
  { id: "actions", initialWidth: 100, minWidth: 80 },
] as const;

/** ✅ as const satisfies — id выводятся как literal → ColumnId (гайд п.9). */
export const SORT_FILTER_COLUMNS = [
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
] as const satisfies readonly ColumnDef[];

/** ✅ ColumnId — union literal id (без "actions") — гайд п.9. */
export type ColumnId = (typeof SORT_FILTER_COLUMNS)[number]["id"];

/** ✅ TableColumnId — union literal id (включая "actions") — гайд п.9. */
export type TableColumnId = (typeof COLUMNS)[number]["id"];

/** ✅ Ключи совпадают с тем, что сгенерировал Orval. */
export const SORT_FIELD_BY_COLUMN: Record<string, TenantSortField | string> = {
  name: TenantSortField.name,
  description: TenantSortField.description,
  active: TenantSortField.active,
};

/** ✅ buildInitialColumnStates — в constants.ts (гайд п.9). */
export const buildInitialColumnStates = (): ColumnStates<ColumnId> =>
  Object.fromEntries(
    SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
  ) as ColumnStates<ColumnId>;