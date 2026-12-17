// frontend/src/core/doctypes/doctypes.constants.ts
import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";

/** Размеры страницы, доступные пользователю. */
export const PAGE_SIZE_OPTIONS: readonly number[] = [10, 15, 25, 50, 100];

/** Сколько кнопок номеров показываем одновременно (включая первую и последнюю). */
export const MAX_VISIBLE_PAGES = 7;

/** ✅ Маппинг id колонки → поле сортировки бэкенда. */
export const SORT_FIELD_BY_COLUMN: Record<string, string> = {
  doctype: "doctype",
  doctype_name: "doctype_name",
  domain_name: "domain_name",
  is_active: "is_active",
  apply_or_tags: "apply_or_tags",
  apply_and_tags: "apply_and_tags",
  tenants: "tenants",
};

/**
 * ✅ as const — id выводятся как literal → TableColumnId (гайд п.9).
 * ✅ Осознанно: колонка «Действия» не ресайзится (последняя, фиксированная ширина).
 */
export const COLUMNS = [
  { id: "doctype", initialWidth: 150, minWidth: 100 },
  { id: "doctype_name", initialWidth: 200, minWidth: 100 },
  { id: "domain_name", initialWidth: 120, minWidth: 80 },
  { id: "is_active", initialWidth: 100, minWidth: 60 },
  { id: "apply_or_tags", initialWidth: 110, minWidth: 60 },
  { id: "apply_and_tags", initialWidth: 110, minWidth: 60 },
  { id: "tenants", initialWidth: 160, minWidth: 120 },
  { id: "actions", initialWidth: 100, minWidth: 80 },
] as const;

/**
 * ✅ as const satisfies — id выводятся как literal → ColumnId (гайд п.9).
 * Единое имя SORT_FILTER_COLUMNS.
 */
export const SORT_FILTER_COLUMNS = [
  { id: "doctype", label: "Код", type: "string" },
  { id: "doctype_name", label: "Название", type: "string" },
  { id: "domain_name", label: "Домен", type: "string" },
  {
    id: "is_active",
    label: "Активен",
    type: "select",
    options: [
      { value: "true", label: "Да" },
      { value: "false", label: "Нет" },
    ],
  },
  { id: "apply_or_tags", label: "Разреш. тэги", type: "string" },
  { id: "apply_and_tags", label: "Обяз. тэги", type: "string" },
  { id: "tenants", label: "Организации", type: "string" },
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