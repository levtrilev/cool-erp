// frontend/src/core/users/users.constants.ts
import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";

/**
 * ✅ as const — id выводятся как literal → TableColumnId (гайд п.9).
 * ✅ Осознанно: колонка «Действия» не ресайзится (последняя, фиксированная ширина).
 */
export const COLUMNS = [
  { id: "name", initialWidth: 200, minWidth: 140 },
  { id: "email", initialWidth: 220, minWidth: 180 },
  { id: "tenant_name", initialWidth: 180, minWidth: 140 },
  { id: "role", initialWidth: 140, minWidth: 120 },
  { id: "actions", initialWidth: 100, minWidth: 80 },
] as const;

/**
 * ✅ as const satisfies — id выводятся как literal → ColumnId (гайд п.9).
 * Единое имя SORT_FILTER_COLUMNS (не USERS_SORT_FILTER_COLUMNS).
 */
export const SORT_FILTER_COLUMNS = [
  { id: "name", label: "Имя", type: "string" },
  { id: "email", label: "Email", type: "string" },
  { id: "tenant_name", label: "Организация", type: "string" },
  { id: "role", label: "Роль", type: "string" },
] as const satisfies readonly ColumnDef[];

/** ✅ ColumnId — union literal id (без "actions") — гайд п.9. */
export type ColumnId = (typeof SORT_FILTER_COLUMNS)[number]["id"];

/** ✅ TableColumnId — union literal id (включая "actions") — гайд п.9. */
export type TableColumnId = (typeof COLUMNS)[number]["id"];

export const ROLE_OPTIONS = [
  { value: "all", label: "Все роли" },
  { value: "superadmin", label: "Суперадмин" },
  { value: "admin", label: "Админ" },
  { value: "user", label: "Пользователь" },
];

/** ✅ buildInitialColumnStates — в constants.ts (гайд п.9). */
export const buildInitialColumnStates = (): ColumnStates<ColumnId> =>
  Object.fromEntries(
    SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
  ) as ColumnStates<ColumnId>;