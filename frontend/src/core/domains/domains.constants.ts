// frontend/src/core/domains/domains.constants.ts
import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";

/**
 * ✅ as const — id выводятся как literal → TableColumnId (гайд п.9).
 * ✅ Осознанно: колонка «Действия» не ресайзится (последняя, фиксированная ширина).
 */
export const COLUMNS = [
  { id: "name", initialWidth: 240, minWidth: 180 },
  { id: "prefix", initialWidth: 90, minWidth: 70 },
  { id: "is_active", initialWidth: 120, minWidth: 100 },
  { id: "description", initialWidth: 250, minWidth: 150 },
  { id: "doctypes_count", initialWidth: 50, minWidth: 80 },
  { id: "actions", initialWidth: 50, minWidth: 50 },
] as const;

/**
 * ✅ as const satisfies — id выводятся как literal → ColumnId (гайд п.9).
 * Единое имя SORT_FILTER_COLUMNS.
 */
export const SORT_FILTER_COLUMNS = [
  { id: "name", label: "Название", type: "string" },
  { id: "prefix", label: "Префикс", type: "string" },
  {
    id: "is_active",
    label: "Статус",
    type: "select",
    options: [
      { value: "true", label: "Активен" },
      { value: "false", label: "Приостановлен" },
    ],
  },
  { id: "description", label: "Описание", type: "string" },
  { id: "doctypes_count", label: "Типов док.", type: "number" },
] as const satisfies readonly ColumnDef[];

/** ✅ ColumnId — union literal id (без "actions") — гайд п.9. */
export type ColumnId = (typeof SORT_FILTER_COLUMNS)[number]["id"];

/** ✅ TableColumnId — union literal id (включая "actions") — гайд п.9. */
export type TableColumnId = (typeof COLUMNS)[number]["id"];

export const SORT_FIELD_BY_COLUMN: Record<string, string> = {
  name: "name",
  prefix: "prefix",
  is_active: "is_active",
  description: "description",
  doctypes_count: "doctypes_count",
};

/** ✅ buildInitialColumnStates — в constants.ts (гайд п.9). */
export const buildInitialColumnStates = (): ColumnStates<ColumnId> =>
  Object.fromEntries(
    SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
  ) as ColumnStates<ColumnId>;