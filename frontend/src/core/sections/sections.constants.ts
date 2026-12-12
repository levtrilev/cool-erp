// frontend/src/core/sections/sections.constants.ts
import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import { SectionSortField } from "@/api/generated/coolERP.schemas";

export const SORT_FILTER_COLUMNS: ColumnDef[] = [
  { id: "name", label: "Название", type: "string" },
  { id: "section_type", label: "Тип раздела", type: "string" },
  { id: "tenant_name", label: "Организация", type: "string" },
  { id: "description", label: "Описание", type: "string" },
  { id: "updated_at", label: "Обновлено", type: "date" },
];

export const COLUMNS = [
  { id: "name", initialWidth: 250, minWidth: 150 },
  { id: "section_type", initialWidth: 200, minWidth: 130 },
  { id: "tenant_name", initialWidth: 180, minWidth: 120 },
  { id: "description", initialWidth: 220, minWidth: 140 },
  { id: "updated_at", initialWidth: 160, minWidth: 120 },
  { id: "actions", initialWidth: 100, minWidth: 80 },
];

// ✅ Ключи совпадают с тем, что сгенерировал Orval
export const SORT_FIELD_BY_COLUMN: Record<string, SectionSortField> = {
  name: SectionSortField.name,
  section_type: SectionSortField.section_type,
  tenant_name: SectionSortField.tenant_name,
  updated_at: SectionSortField.updated_at,
};

export const buildInitialColumnStates = (): ColumnStates =>
  Object.fromEntries(
    SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
  );