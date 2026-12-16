// frontend/src/modules/sales/orders/orders.utils.ts
import { getSalesOrdersSalesOrdersGet } from "@/api/generated/sales-orders/sales-orders";
import type {
  SalesOrderResponseSchema,
  TablePreferenceSchema,
} from "@/api/generated/coolERP.schemas";
import {
  columnStatesToStored,
  columnStatesFromStored,
} from "@/lib/ui-preferences/tableColumnStates";
import type { ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import {
  locateRecord as locateRecordGeneric,
  type RecordLocation,
} from "@/lib/reusable/tableLocate.utils";
import {
  SORT_FILTER_COLUMNS,
  buildInitialColumnStates,
  type ColumnId,
} from "./orders.constants";

export type { RecordLocation } from "@/lib/reusable/tableLocate.utils";

export interface OrdersTableViewState {
  /** ✅ Generic ColumnId — типобезопасно (гайд п.10) */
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
    // ✅ Явный generic ColumnId — иначе TS выведет TId как первый id массива (гайд п.10)
    columnStates: columnStatesFromStored<ColumnId>(
      stored.column_states,
      SORT_FILTER_COLUMNS,
    ),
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

// ── Группировка по дате (гайд п.16, п.30.2) ─────────────────────────
// ✅ Intl.DateTimeFormat — module-level (не создаётся на каждый вызов)
const GROUP_DATE_FORMATTER = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

const formatGroupDate = (iso: string | null | undefined): string =>
  iso ? GROUP_DATE_FORMATTER.format(new Date(iso)) : "Без даты";

/**
 * ✅ Единая функция для Table/Cards (гайд п.16).
 * Гейтинг по активной сортировке: если sortColumnId не дата — возвращает null.
 * Это закрывает P2-3 (группировка не согласована с сортировкой).
 */
export const getOrderGroupDate = (
  item: SalesOrderResponseSchema,
  sortColumnId: string | null,
): string | null => {
  if (sortColumnId === "updated_at") return formatGroupDate(item.updated_at);
  if (sortColumnId === "doc_date") return formatGroupDate(item.doc_date);
  if (sortColumnId === "delivery_due_date")
    return formatGroupDate(item.delivery_due_date);
  return null;
};