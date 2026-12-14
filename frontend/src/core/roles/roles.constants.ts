// frontend/src/core/roles/roles.constants.ts
import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";

export const COLUMNS = [
  { id: "name", initialWidth: 180, minWidth: 120 },
  { id: "description", initialWidth: 250, minWidth: 150 },
  { id: "sections", initialWidth: 300, minWidth: 200 },
  { id: "users", initialWidth: 300, minWidth: 200 },
  { id: "actions", initialWidth: 80, minWidth: 80 },
];

// ✅ Возвращаем колонки для шапки, чтобы DocumentTable их отрисовал
export const SORT_FILTER_COLUMNS: ColumnDef[] = [
  { id: "name", label: "Название", type: "string" },
  { id: "description", label: "Описание", type: "string" },
  { id: "sections", label: "Разделы", type: "string" },
  { id: "users", label: "Пользователи", type: "string" },
];

export const buildInitialColumnStates = (): ColumnStates => {
  return {
    name: { sort: null, filter: null },
    description: { sort: null, filter: null },
    sections: { sort: null, filter: null },
    users: { sort: null, filter: null },
    actions: { sort: null, filter: null },
  };
};