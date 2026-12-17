// frontend/src/modules/sales/goods/goods.constants.ts
import { SalesGoodsSortField } from "@/api/generated/coolERP.schemas";
import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";

/**
 * ✅ P3: колонка «Раздел» скрыта ТОЛЬКО из представления.
 * Определение колонки, ширина и JSX оставлены в коде под этим флагом:
 * возврат в таблицу = переключение флага на true без иных правок.
 */
export const SHOW_SECTION_COLUMN = false;

/**
 * ✅ Маппинг id колонки → поле сортировки бэкенда.
 * Расширяем тип Record<string, SalesGoodsSortField | string> — без кастов.
 */
export const SORT_FIELD_BY_COLUMN: Record<string, SalesGoodsSortField | string> = {
  name: SalesGoodsSortField.name,
  item_type_name: SalesGoodsSortField.item_type_name,
  updated_at: SalesGoodsSortField.updated_at,
  author_name: "author_name",
  description: "description",
  doc_number: "doc_number",
  doc_date: "doc_date",
  doc_status: "doc_status",
};

/**
 * ✅ as const — id выводятся как literal → TableColumnId (гайд п.9).
 * ✅ P3: COLUMNS всегда содержит section_name — ширина сохраняется.
 * ✅ Осознанно: колонка «Действия» не ресайзится (последняя, фиксированная ширина).
 */
export const COLUMNS = [
  { id: "name", initialWidth: 200, minWidth: 140 },
  { id: "item_type_name", initialWidth: 170, minWidth: 110 },
  { id: "description", initialWidth: 200, minWidth: 100 },
  { id: "author_name", initialWidth: 150, minWidth: 100 },
  { id: "doc_number", initialWidth: 120, minWidth: 80 },
  { id: "doc_date", initialWidth: 110, minWidth: 80 },
  { id: "doc_status", initialWidth: 130, minWidth: 100 },
  { id: "section_name", initialWidth: 160, minWidth: 100 }, // P3 (скрыто)
  { id: "updated_at", initialWidth: 150, minWidth: 110 },
  { id: "actions", initialWidth: 100, minWidth: 80 },
] as const;

/**
 * ✅ as const satisfies — id выводятся как literal → ColumnId (гайд п.9).
 * Единое имя SORT_FILTER_COLUMNS (не GOODS_SORT_FILTER_COLUMNS) — как в orders/notes.
 */
export const SORT_FILTER_COLUMNS = [
  { id: "name", label: "Название", type: "string" },
  { id: "item_type_name", label: "Тип номенклатуры", type: "string" },
  { id: "author_name", label: "Автор", type: "string" },
  { id: "description", label: "Описание", type: "string" },
  { id: "doc_number", label: "Номер", type: "string" },
  { id: "doc_date", label: "Дата", type: "date" },
  {
    id: "doc_status",
    label: "Статус",
    type: "select",
    options: [
      { value: "draft", label: "Черновик" },
      { value: "pending", label: "На утверждении" },
      { value: "approved", label: "Утверждён" },
      { value: "active", label: "Действует" },
      { value: "archived", label: "Архив" },
    ],
  },
  { id: "updated_at", label: "Обновлено", type: "date" },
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