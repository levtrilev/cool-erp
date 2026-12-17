// frontend/src/modules/sales/item_types/item-types.constants.ts
import { SalesItemTypeSortField } from "@/api/generated/coolERP.schemas";
import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import { ITEM_CLASS_LABELS } from "./schemas";

/**
 * ✅ Маппинг id колонки → поле сортировки бэкенда.
 * Расширяем тип Record<string, SalesItemTypeSortField | string> — без кастов.
 */
export const SORT_FIELD_BY_COLUMN: Record<
  string,
  SalesItemTypeSortField | string
> = {
  name: SalesItemTypeSortField.name,
  item_class: SalesItemTypeSortField.item_class,
  vat_rate: SalesItemTypeSortField.vat_rate,
  doc_number: SalesItemTypeSortField.doc_number,
  updated_at: SalesItemTypeSortField.updated_at,
  doc_status: "doc_status",
  author_name: "author_name",
  section_name: "section_name",
};

/**
 * ✅ as const — id выводятся как literal → TableColumnId (гайд п.9).
 * ✅ Осознанно: колонка «Действия» не ресайзится (последняя, фиксированная ширина).
 */
export const COLUMNS = [
  { id: "name", initialWidth: 220, minWidth: 160 },
  { id: "item_class", initialWidth: 110, minWidth: 100 },
  { id: "vat_rate", initialWidth: 80, minWidth: 70 },
  { id: "base_uom", initialWidth: 80, minWidth: 60 },
  { id: "author_name", initialWidth: 140, minWidth: 100 },
  { id: "section_name", initialWidth: 140, minWidth: 100 },
  { id: "doc_status", initialWidth: 130, minWidth: 100 },
  { id: "doc_number", initialWidth: 100, minWidth: 80 },
  { id: "updated_at", initialWidth: 140, minWidth: 120 },
  { id: "actions", initialWidth: 100, minWidth: 80 },
] as const;

/**
 * ✅ as const satisfies — id выводятся как literal → ColumnId (гайд п.9).
 * Единое имя SORT_FILTER_COLUMNS (не ITEM_TYPES_SORT_COLUMNS) — как в orders/notes/goods.
 */
export const SORT_FILTER_COLUMNS = [
  { id: "name", label: "Наименование", type: "string" },
  {
    id: "item_class",
    label: "Тип",
    type: "select",
    options: Object.entries(ITEM_CLASS_LABELS).map(([value, label]) => ({
      value,
      label,
    })),
  },
  { id: "vat_rate", label: "НДС %", type: "number" },
  { id: "base_uom", label: "Ед. изм.", type: "string" },
  { id: "author_name", label: "Автор", type: "string" },
  { id: "section_name", label: "Раздел", type: "string" },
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
  { id: "doc_number", label: "Номер", type: "string" },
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