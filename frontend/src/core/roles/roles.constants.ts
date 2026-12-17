// frontend/src/core/roles/roles.constants.ts
import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";

/**
 * ✅ as const — id выводятся как literal → TableColumnId (гайд п.9).
 * ✅ Осознанно: колонка «Действия» не ресайзится (последняя, фиксированная ширина).
 */
export const COLUMNS = [
  { id: "name", initialWidth: 180, minWidth: 120 },
  { id: "description", initialWidth: 250, minWidth: 150 },
  { id: "sections", initialWidth: 300, minWidth: 200 },
  { id: "users", initialWidth: 300, minWidth: 200 },
  { id: "actions", initialWidth: 80, minWidth: 80 },
] as const;

/**
 * ✅ as const satisfies — id выводятся как literal → ColumnId (гайд п.9).
 * Единое имя SORT_FILTER_COLUMNS.
 */
export const SORT_FILTER_COLUMNS = [
  { id: "name", label: "Название", type: "string" },
  { id: "description", label: "Описание", type: "string" },
  { id: "sections", label: "Разделы", type: "string" },
  { id: "users", label: "Пользователи", type: "string" },
] as const satisfies readonly ColumnDef[];

/** ✅ ColumnId — union literal id (без "actions") — гайд п.9. */
export type ColumnId = (typeof SORT_FILTER_COLUMNS)[number]["id"];

/** ✅ TableColumnId — union literal id (включая "actions") — гайд п.9. */
export type TableColumnId = (typeof COLUMNS)[number]["id"];

/** ✅ buildInitialColumnStates — в constants.ts (гайд п.9). */
export const buildInitialColumnStates = (): ColumnStates<ColumnId> =>
  Object.fromEntries(
    SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
  ) as ColumnStates<ColumnId>;