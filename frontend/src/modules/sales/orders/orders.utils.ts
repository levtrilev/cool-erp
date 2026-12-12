// frontend/src/modules/sales/orders/orders.utils.ts
import { getSalesOrdersSalesOrdersGet } from "@/api/generated/sales-orders/sales-orders";
import type { SalesOrderResponseSchema, TablePreferenceSchema } from "@/api/generated/coolERP.schemas";
import { columnStatesToStored, columnStatesFromStored } from "@/lib/ui-preferences/tableColumnStates";
import type { ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import { locateRecord as locateRecordGeneric, type RecordLocation } from "@/lib/reusable/tableLocate.utils";
import { SORT_FILTER_COLUMNS, buildInitialColumnStates } from "./orders.constants";

export type { RecordLocation } from "@/lib/reusable/tableLocate.utils";

export interface OrdersTableViewState {
  columnStates: ColumnStates;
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

export const toStoredOrders = (state: OrdersTableViewState): TablePreferenceSchema => ({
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
    columnStates: columnStatesFromStored(stored.column_states, SORT_FILTER_COLUMNS),
    search: stored.search ?? "",
    page: stored.page ?? 1,
    pageSize: stored.page_size ?? 15,
  };
};

export const locateRecord = (
  id: string,
  filters: OrdersQueryFilters,
  pageSize: number,
): Promise<RecordLocation | null> =>
  locateRecordGeneric<SalesOrderResponseSchema>({
    id,
    pageSize,
    fetchPage: ({ skip, limit }) =>
      getSalesOrdersSalesOrdersGet({ ...filters, skip, limit }),
  });

/** ✅ Тип-расширение ответа с именами (гайд п.10). */
export type SalesOrderResponseWithNames = SalesOrderResponseSchema & {
  customer_name?: string;
  supplier_name?: string;
  manager_name?: string;
  currency_name?: string;
  section_name?: string;
};