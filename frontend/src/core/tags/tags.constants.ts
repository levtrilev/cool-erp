// frontend/src/core/tags/tags.constants.ts
import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";

/**
 * ✅ as const — id выводятся как literal → TableColumnId (гайд п.9).
 * ✅ `actions` — техническая колонка (не рендерится, `actions` не передаётся в DocumentTable),
 *    но нужна для совместимости `widths` с `Record<TId | "actions", number>`.
 */
export const COLUMNS = [
  { id: "tag", initialWidth: 250, minWidth: 150 },
  { id: "users", initialWidth: 450, minWidth: 250 },
  { id: "count", initialWidth: 80, minWidth: 60 },
  { id: "actions", initialWidth: 0, minWidth: 0 },
] as const;

/**
 * ✅ as const satisfies — id выводятся как literal → ColumnId (гайд п.9).
 * Единое имя SORT_FILTER_COLUMNS.
 */
export const SORT_FILTER_COLUMNS = [
  { id: "tag", label: "Тег", type: "string" },
  { id: "users", label: "Пользователи", type: "string" },
  { id: "count", label: "Кол-во", type: "string" },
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