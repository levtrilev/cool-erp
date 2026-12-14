// frontend/src/core/users/users.constants.ts

import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";

/** Колонки таблицы пользователей (для `useResizableColumns` / `DocumentTable`). */
export const COLUMNS = [
  { id: "name", initialWidth: 200, minWidth: 140 },
  { id: "email", initialWidth: 220, minWidth: 180 },
  { id: "tenant_name", initialWidth: 180, minWidth: 140 },
  { id: "role", initialWidth: 140, minWidth: 120 },
  { id: "actions", initialWidth: 100, minWidth: 80 },
];

/** Колонки сортировки/фильтров (для `ColumnHeaderMenu`). */
export const USERS_SORT_FILTER_COLUMNS: ColumnDef[] = [
  { id: "name", label: "Имя", type: "string" },
  { id: "email", label: "Email", type: "string" },
  { id: "tenant_name", label: "Организация", type: "string" },
  { id: "role", label: "Роль", type: "string" },
];

export const ROLE_OPTIONS = [
  { value: "all", label: "Все роли" },
  { value: "superadmin", label: "Суперадмин" },
  { value: "admin", label: "Админ" },
  { value: "user", label: "Пользователь" },
];

/** Начальное состояние колонок. */
export const buildInitialColumnStates = (): ColumnStates =>
  Object.fromEntries(
    USERS_SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
  );