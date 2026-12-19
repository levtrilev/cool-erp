// frontend/src/modules/inventory/warehouses/warehouses.utils.ts
import { listWarehousesInventoryWarehousesGet } from "@/api/generated/inventory-warehouses/inventory-warehouses";
import {
  WarehouseSortField,
  type InvWarehouseResponseSchema,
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
} from "./warehouses.constants";

export type WarehouseResponseWithNames = InvWarehouseResponseSchema & {
  section_name?: string;
  author_name?: string;
};

export interface WarehousesTableViewState {
  columnStates: ColumnStates<ColumnId>;
  search: string;
  page: number;
  pageSize: number;
}

export type WarehousesQueryFilters = Omit<
  NonNullable<Parameters<typeof listWarehousesInventoryWarehousesGet>[0]>,
  "skip" | "limit"
>;

export const WAREHOUSES_TABLE_DEFAULT_STATE: WarehousesTableViewState = {
  columnStates: buildInitialColumnStates(),
  search: "",
  page: 1,
  pageSize: 15,
};

export const toStoredWarehouses = (
  state: WarehousesTableViewState,
): TablePreferenceSchema => ({
  column_states: columnStatesToStored(state.columnStates),
  search: state.search,
  page: state.page,
  page_size: state.pageSize,
});

export const fromStoredWarehouses = (
  stored: TablePreferenceSchema | undefined,
  defaults: WarehousesTableViewState,
): WarehousesTableViewState => {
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

// ── Группировка по дате (гайд п.16, п.30.2) ─────────────────────────
const GROUP_DATE_FORMATTER = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

const formatGroupDate = (iso: string | null | undefined): string =>
  iso ? GROUP_DATE_FORMATTER.format(new Date(iso)) : "Без даты";

export const getWarehouseGroupDate = (
  item: InvWarehouseResponseSchema,
  sortColumnId: ColumnId | null,
): string | null => {
  if (sortColumnId === WarehouseSortField.updated_at) {
    return formatGroupDate(item.updated_at);
  }
  return null;
};