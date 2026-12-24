// frontend/src/modules/sales/orders/orders.utils.ts
import { getSalesOrdersSalesOrdersGet } from "@/api/generated/sales-orders/sales-orders";
import {
    SalesOrderSortField,
    type SalesOrderResponseSchema,
    type TablePreferenceSchema,
} from "@/api/generated/coolERP.schemas";
import {
    columnStatesToStored,
    columnStatesFromStored,
} from "@/lib/ui-preferences/tableColumnStates_d";
import type { ColumnStates } from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";
import {
    SORT_FILTER_COLUMNS,
    buildInitialColumnStates,
    type ColumnId,
} from "./orders.constants";

export type SalesOrderResponseWithNames = SalesOrderResponseSchema & {
    customer_name?: string;
    supplier_name?: string;
    manager_name?: string;
    currency_name?: string;
    section_name?: string;
};

export interface OrdersTableViewState {
    columnStates: ColumnStates<ColumnId>;
    search: string;
    page: number;
    pageSize: number;
}

export type OrdersQueryFilters = Omit<
    NonNullable<Parameters<typeof getSalesOrdersSalesOrdersGet>[0]>,
    "skip" | "limit"
>;

export const ORDERS_TABLE_DEFAULT_STATE: OrdersTableViewState = {
    columnStates: buildInitialColumnStates(),
    search: "",
    page: 1,
    pageSize: 15,
};

export const toStoredOrders = (
    state: OrdersTableViewState,
): TablePreferenceSchema => ({
    column_states: columnStatesToStored(state.columnStates),
    search: state.search,
    page: state.page,
    page_size: state.pageSize,
});

export const fromStoredOrders = (
    stored: TablePreferenceSchema | undefined,
    defaults: OrdersTableViewState,
): OrdersTableViewState => {
    if (stored === undefined) return defaults;
    return {
        columnStates: columnStatesFromStored<ColumnId>(
            stored.column_states,
            SORT_FILTER_COLUMNS,
        ),
        search: stored.search ?? "",
        page: stored.page ?? 1,
        pageSize: stored.page_size ?? 15,
    };
};

// ── Группировка по дате ────────────────────────────────────────────
const GROUP_DATE_FORMATTER = new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
});

const DATE_FORMATTER = new Intl.DateTimeFormat("ru-RU");
const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
});

export const formatOrderDate = (iso: string | null | undefined): string =>
    iso ? DATE_FORMATTER.format(new Date(iso)) : "—";

export const formatOrderDateTime = (iso: string | null | undefined): string =>
    iso ? DATE_TIME_FORMATTER.format(new Date(iso)) : "—";

const formatGroupDate = (iso: string | null | undefined): string =>
    iso ? GROUP_DATE_FORMATTER.format(new Date(iso)) : "Без даты";

/**
 * ✅ Единая функция для Table/Cards (гайд п.16).
 * ✅ sortColumnId: ColumnId | null (гайд п.3, v2.6).
 * ✅ Сравнение через enum SalesOrderSortField, не строкой (гайд п.9, п.16, v2.6).
 * Гейтинг по активной сортировке: если sortColumnId не дата — возвращает null.
 */
export const getOrderGroupDate = (
    item: SalesOrderResponseSchema,
    sortColumnId: ColumnId | null,
): string | null => {
    if (sortColumnId === SalesOrderSortField.updated_at) {
        return formatGroupDate(item.updated_at);
    }
    if (sortColumnId === SalesOrderSortField.doc_date) {
        return formatGroupDate(item.doc_date);
    }
    if (sortColumnId === SalesOrderSortField.delivery_due_date) {
        return formatGroupDate(item.delivery_due_date);
    }
    return null;
};