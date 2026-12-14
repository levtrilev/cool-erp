// frontend/src/modules/sales/orders/orders.constants.ts
import { SalesOrderSortField } from "@/api/generated/coolERP.schemas";
import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import { DOC_STATUS_LABELS } from "./schemas";

/** Маппинг id колонки → поле сортировки бэкенда. */
export const SORT_FIELD_BY_COLUMN: Record<string, SalesOrderSortField | string> = {
  doc_number: SalesOrderSortField.doc_number,
  doc_date: SalesOrderSortField.doc_date,
  delivery_due_date: "delivery_due_date",
  customer_name: SalesOrderSortField.customer_name,
  supplier_name: SalesOrderSortField.supplier_name,
  doc_status: SalesOrderSortField.doc_status,
  total_amount: SalesOrderSortField.total_amount,
  updated_at: SalesOrderSortField.updated_at,
};

export const COLUMNS = [
  { id: "doc_number", initialWidth: 120, minWidth: 80 },
  { id: "doc_date", initialWidth: 120, minWidth: 80 },
  { id: "delivery_due_date", initialWidth: 120, minWidth: 90 },
  { id: "customer_name", initialWidth: 200, minWidth: 120 },
  { id: "supplier_name", initialWidth: 200, minWidth: 120 },
  { id: "doc_status", initialWidth: 130, minWidth: 100 },
  { id: "total_amount", initialWidth: 120, minWidth: 80 },
  { id: "updated_at", initialWidth: 160, minWidth: 120 },
  { id: "actions", initialWidth: 100, minWidth: 80 },
];

/** ✅ Единое имя: SORT_FILTER_COLUMNS (гайд п.9). */
export const SORT_FILTER_COLUMNS: ColumnDef[] = [
  { id: SalesOrderSortField.doc_number, label: "Номер", type: "string" },
  { id: SalesOrderSortField.doc_date, label: "Дата", type: "date" },
  { id: "delivery_due_date", label: "Дата исполнения", type: "date" },
  { id: SalesOrderSortField.customer_name, label: "Заказчик", type: "string" },
  { id: SalesOrderSortField.supplier_name, label: "Поставщик", type: "string" },
  {
    id: SalesOrderSortField.doc_status,
    label: "Статус",
    type: "select",
    options: Object.entries(DOC_STATUS_LABELS).map(([value, label]) => ({
      value,
      label,
    })),
  },
  { id: SalesOrderSortField.total_amount, label: "Сумма", type: "number" },
  { id: SalesOrderSortField.updated_at, label: "Обновлено", type: "date" },
];

/** ✅ buildInitialColumnStates — в constants.ts (гайд п.9). */
export const buildInitialColumnStates = (): ColumnStates =>
  Object.fromEntries(
    SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
  );