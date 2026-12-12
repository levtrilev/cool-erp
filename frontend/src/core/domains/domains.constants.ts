// frontend/src/core/domains/domains.constants.ts
import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";

export const COLUMNS = [
    { id: "name", initialWidth: 240, minWidth: 180 },
    { id: "prefix", initialWidth: 90, minWidth: 70 },
    { id: "is_active", initialWidth: 120, minWidth: 100 },
    // ✅ Уменьшили ширину описания, чтобы освободить место
    { id: "description", initialWidth: 250, minWidth: 150 }, 
    // ✅ Жесткая ширина для типов (80px)
    { id: "doctypes_count", initialWidth: 50, minWidth: 80 }, 
    // ✅ Ширина под одну кнопку (50px)
    { id: "actions", initialWidth: 50, minWidth: 50 }, 
];

export const SORT_FILTER_COLUMNS: ColumnDef[] = [
  { id: "name", label: "Название", type: "string" },
  { id: "prefix", label: "Префикс", type: "string" },
  {
    id: "is_active",
    label: "Статус",
    type: "select" as const,
    options: [
      { value: "true", label: "Активен" },
      { value: "false", label: "Приостановлен" },
    ],
  },
  { id: "description", label: "Описание", type: "string" as const },
  { id: "doctypes_count", label: "Типов док.", type: "number" as const },
];

export const SORT_FIELD_BY_COLUMN: Record<string, string> = {
  name: "name",
  prefix: "prefix",
  is_active: "is_active",
  description: "description",
  doctypes_count: "doctypes_count",
};

export const buildInitialColumnStates = (): ColumnStates =>
  Object.fromEntries(
    SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
  );