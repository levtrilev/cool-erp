import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";

export const COLUMNS = [
  { id: "name", initialWidth: 180, minWidth: 120 },
  { id: "description", initialWidth: 200, minWidth: 100 },
  { id: "section_name", initialWidth: 160, minWidth: 100 },
  { id: "author_name", initialWidth: 150, minWidth: 100 },
  { id: "updated_at", initialWidth: 140, minWidth: 100 },
  { id: "actions", initialWidth: 80, minWidth: 60 },
];

export const SORT_FILTER_COLUMNS: ColumnDef[] = [
  { id: "name", label: "Название", type: "string" },
  { id: "description", label: "Описание", type: "string" },
  { id: "section_name", label: "Раздел", type: "string" },
  { id: "author_name", label: "Автор", type: "string" },
  { id: "updated_at", label: "Обновлено", type: "date" },
];

export const buildInitialColumnStates = (): ColumnStates =>
  Object.fromEntries(
    SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
  );