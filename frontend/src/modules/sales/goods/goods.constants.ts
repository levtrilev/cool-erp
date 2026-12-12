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
 * Если здесь нет колонки, сортировка по ней не будет отправлена на сервер.
 */
export const SORT_FIELD_BY_COLUMN: Record<string, SalesGoodsSortField> = {
  name: SalesGoodsSortField.name,
  item_type_name: SalesGoodsSortField.item_type_name,
  updated_at: SalesGoodsSortField.updated_at,
  author_name: "author_name" as SalesGoodsSortField,
  description: "description" as SalesGoodsSortField,
  doc_number: "doc_number" as SalesGoodsSortField,
  doc_date: "doc_date" as SalesGoodsSortField,
  doc_status: "doc_status" as SalesGoodsSortField,
};

/** ✅ P3: COLUMNS всегда содержит section_name — ширина сохраняется. */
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
];

/** ✅ Сортировка/фильтры по колонкам (как SORT_FILTER_COLUMNS в notes). */
export const GOODS_SORT_FILTER_COLUMNS: ColumnDef[] = [
  { id: SalesGoodsSortField.name, label: "Название", type: "string" },
  { id: SalesGoodsSortField.item_type_name, label: "Тип номенклатуры", type: "string" },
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
  { id: SalesGoodsSortField.updated_at, label: "Обновлено", type: "date" },
];

export const buildInitialColumnStates = (): ColumnStates =>
  Object.fromEntries(
    GOODS_SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
  );