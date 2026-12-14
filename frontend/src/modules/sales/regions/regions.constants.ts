import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";

export const COLUMNS = [
  { id: "name", initialWidth: 200, minWidth: 140 },
  { id: "capital", initialWidth: 160, minWidth: 120 },
  { id: "code", initialWidth: 110, minWidth: 90 },
  { id: "area", initialWidth: 160, minWidth: 120 },
  { id: "updated_at", initialWidth: 150, minWidth: 120 },
  { id: "actions", initialWidth: 100, minWidth: 80 },
];

export const SORT_FILTER_COLUMNS: ColumnDef[] = [
  { id: "name", label: "Название", type: "string" },
  { id: "capital", label: "Административный центр", type: "string" },
  { id: "code", label: "Код", type: "string" },
  { id: "area", label: "Область / округ", type: "string" },
  { id: "updated_at", label: "Обновлено", type: "date" },
];

export const buildInitialColumnStates = (): ColumnStates =>
  Object.fromEntries(
    SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
  );


/**
 * Глобальный справочник регионов (ТЗ §4.3).
 * Создаётся в фиксированном тенанте/разделе «Общий», виден всем организациям.
 * TODO: получать с бэкенда (GET /api/v1/system/global-section) вместо хардкода.
 */
export const SUPERADMIN_TENANT_ID = "38d6532a-e1b7-45c5-ab41-11317528d85e";
export const COMMON_SECTION_ID = "61a895ab-58cd-45d4-beba-f563f395d333";
export const COMMON_SECTION_NAME = "Общий";