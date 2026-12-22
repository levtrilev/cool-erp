// frontend/src/modules/sales/regions/regions.constants.ts
import { SalesRegionSortField } from "@/api/generated/coolERP.schemas";
import type { ColumnDef, ColumnStates } from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";

/**
 * ✅ as const — id выводятся как literal → TableColumnId (гайд п.9).
 * ✅ Осознанно: колонка «Действия» не ресайзится (последняя, фиксированная ширина).
 */
export const COLUMNS = [
  { id: "name", initialWidth: 200, minWidth: 140 },
  { id: "capital", initialWidth: 160, minWidth: 120 },
  { id: "code", initialWidth: 110, minWidth: 90 },
  { id: "area", initialWidth: 160, minWidth: 120 },
  { id: "updated_at", initialWidth: 150, minWidth: 120 },
  { id: "actions", initialWidth: 100, minWidth: 80 },
] as const;

/**
 * ✅ as const satisfies — id выводятся как enum-значения SalesRegionSortField → ColumnId (гайд п.9, v2.6).
 */
export const SORT_FILTER_COLUMNS = [
  { id: SalesRegionSortField.name, label: "Название", type: "string" },
  { id: SalesRegionSortField.capital, label: "Административный центр", type: "string" },
  { id: SalesRegionSortField.code, label: "Код", type: "string" },
  { id: SalesRegionSortField.area, label: "Область / округ", type: "string" },
  { id: SalesRegionSortField.updated_at, label: "Обновлено", type: "date" },
] as const satisfies readonly ColumnDef[];

/** ✅ ColumnId — union enum-значений (без "actions") — гайд п.9, v2.6. */
export type ColumnId = (typeof SORT_FILTER_COLUMNS)[number]["id"];

/** ✅ TableColumnId — union literal id (включая "actions") — гайд п.9. */
export type TableColumnId = (typeof COLUMNS)[number]["id"];

/**
 * ✅ SORT_FIELD_BY_COLUMN — id → поле сортировки (enum, не string) — гайд п.3, п.9, v2.6.
 * Ключи — строковые значения id колонок, значения — enum SalesRegionSortField.
 */
export const SORT_FIELD_BY_COLUMN: Record<string, SalesRegionSortField> = {
  name: SalesRegionSortField.name,
  capital: SalesRegionSortField.capital,
  code: SalesRegionSortField.code,
  area: SalesRegionSortField.area,
  updated_at: SalesRegionSortField.updated_at,
};

/** ✅ buildInitialColumnStates — в constants.ts (гайд п.9). */
export const buildInitialColumnStates = (): ColumnStates<ColumnId> =>
  Object.fromEntries(
    SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
  ) as ColumnStates<ColumnId>;

/**
 * Глобальный справочник регионов (ТЗ §4.3).
 * Создаётся в фиксированном тенанте/разделе «Общий», виден всем организациям.
 * TODO: получать с бэкенда (GET /api/v1/system/global-section) вместо хардкода.
 */
export const SUPERADMIN_TENANT_ID = "38d6532a-e1b7-45c5-ab41-11317528d85e";
export const COMMON_SECTION_ID = "61a895ab-58cd-45d4-beba-f563f395d333";
export const COMMON_SECTION_NAME = "Общий";