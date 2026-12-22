// frontend/src/modules/sales/orders/orders.constants.ts
import { SalesOrderSortField } from "@/api/generated/coolERP.schemas";
import type { ColumnDef, ColumnStates } from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";
import { DOC_STATUS_LABELS } from "./schemas";

export const SORT_FIELD_BY_COLUMN: Record<string, SalesOrderSortField> = {
    doc_number: SalesOrderSortField.doc_number,
    doc_date: SalesOrderSortField.doc_date,
    customer_name: SalesOrderSortField.customer_name,
    supplier_name: SalesOrderSortField.supplier_name,
    doc_status: SalesOrderSortField.doc_status,
    total_amount: SalesOrderSortField.total_amount,
    updated_at: SalesOrderSortField.updated_at,
    delivery_due_date: SalesOrderSortField.delivery_due_date,
};

export const COLUMNS = [
    { id: "doc_number",         initialWidth: 120, minWidth: 80 },
    { id: "doc_date",           initialWidth: 110, minWidth: 80 },
    { id: "customer_name",      initialWidth: 180, minWidth: 120 },
    { id: "supplier_name",      initialWidth: 180, minWidth: 120 },
    { id: "doc_status",         initialWidth: 120, minWidth: 100 },
    { id: "total_amount",       initialWidth: 120, minWidth: 100 },
    { id: "delivery_due_date",  initialWidth: 130, minWidth: 100 },
    { id: "updated_at",         initialWidth: 150, minWidth: 120 },
    { id: "actions",            initialWidth: 90,  minWidth: 80 },
] as const;

export const SORT_FILTER_COLUMNS = [
    { id: SalesOrderSortField.doc_number, label: "Номер", type: "string" },
    { id: SalesOrderSortField.doc_date, label: "Дата", type: "date" },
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
    { id: SalesOrderSortField.delivery_due_date, label: "Срок исполнения", type: "date" },
    { id: SalesOrderSortField.updated_at, label: "Обновлено", type: "date" },
] as const satisfies readonly ColumnDef[];

export type ColumnId = (typeof SORT_FILTER_COLUMNS)[number]["id"];
export type TableColumnId = (typeof COLUMNS)[number]["id"];

export const buildInitialColumnStates = (): ColumnStates<ColumnId> =>
    Object.fromEntries(
        SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
    ) as ColumnStates<ColumnId>;