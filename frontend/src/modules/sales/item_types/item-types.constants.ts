// frontend/src/modules/sales/item_types/item-types.constants.ts
import { SalesItemTypeSortField } from "@/api/generated/coolERP.schemas";
import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import { ITEM_CLASS_LABELS } from "./schemas";

export const SORT_FIELD_BY_COLUMN: Record<string, SalesItemTypeSortField> = {
  name: SalesItemTypeSortField.name,
  item_class: SalesItemTypeSortField.item_class,
  vat_rate: SalesItemTypeSortField.vat_rate,
  doc_number: SalesItemTypeSortField.doc_number,
  updated_at: SalesItemTypeSortField.updated_at,
  doc_status: "doc_status" as SalesItemTypeSortField,
  author_name: "author_name" as SalesItemTypeSortField,
  section_name: "section_name" as SalesItemTypeSortField,
};

// ✅ Массив ТОЛЬКО с initialWidth и minWidth (для useResizableColumns)
export const COLUMNS = [
  { id: "name", initialWidth: 220, minWidth: 160 },
  { id: "item_class", initialWidth: 110, minWidth: 100 },
  { id: "vat_rate", initialWidth: 80, minWidth: 70 },
  { id: "base_uom", initialWidth: 80, minWidth: 60 },
  { id: "author_name", initialWidth: 140, minWidth: 100 },
  { id: "section_name", initialWidth: 140, minWidth: 100 },
  { id: "doc_status", initialWidth: 130, minWidth: 100 }, // ✅ ДОБАВЛЕНО
  { id: "doc_number", initialWidth: 100, minWidth: 80 },
  { id: "updated_at", initialWidth: 140, minWidth: 120 },
  { id: "actions", initialWidth: 100, minWidth: 80 },
];

// ✅ Массив ТОЛЬКО с id, label и type (для сортировки и заголовков)
export const ITEM_TYPES_SORT_COLUMNS: ColumnDef[] = [
  { id: SalesItemTypeSortField.name, label: "Наименование", type: "string" },
  {
    id: SalesItemTypeSortField.item_class,
    label: "Тип",
    type: "select",
    options: Object.entries(ITEM_CLASS_LABELS).map(([value, label]) => ({
      value,
      label,
    })),
  },
  { id: SalesItemTypeSortField.vat_rate, label: "НДС %", type: "number" },
  { id: "base_uom", label: "Ед. изм.", type: "string" },
  { id: "author_name", label: "Автор", type: "string" },
  { id: "section_name", label: "Раздел", type: "string" },
  // ✅ ДОБАВЛЕНО:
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
    ]
  },
  { id: SalesItemTypeSortField.doc_number, label: "Номер", type: "string" },
  { id: SalesItemTypeSortField.updated_at, label: "Обновлено", type: "date" },
];

export const buildInitialColumnStates = (): ColumnStates =>
  Object.fromEntries(
    ITEM_TYPES_SORT_COLUMNS.map((c) => [c.id, { sort: null, filter: null }])
  );