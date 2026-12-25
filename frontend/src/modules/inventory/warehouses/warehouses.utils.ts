// frontend/src/modules/inventory/warehouses/warehouses.utils.ts
import { listWarehousesInventoryWarehousesGet } from "@/api/generated/inventory-warehouses/inventory-warehouses";
import {
  WarehouseSortField,
  type InvWarehouseResponseSchema,
  type TablePreferenceSchemaInput,
} from "@/api/generated/coolERP.schemas";
import {
  columnStatesToStored,
  columnStatesFromStored,
} from "@/lib/ui-preferences/tableColumnStates";
import type { ColumnStates } from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";
import type { HeaderFiltersState } from "@/lib/ui-preferences/useTableFilters";
import type { UiTablePreference } from "@/lib/ui-preferences/types";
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
  headerFilters: HeaderFiltersState;   // ← добавить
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
  headerFilters: {},                   // ← добавить
};

export const toStoredWarehouses = (
  state: WarehousesTableViewState,
): TablePreferenceSchemaInput => ({     // ← Input вместо TablePreferenceSchema
  column_states: columnStatesToStored(state.columnStates),
  search: state.search,
  page: state.page,
  page_size: state.pageSize,
  header_filters: state.headerFilters as TablePreferenceSchemaInput["header_filters"],  // ← добавить
});

export const fromStoredWarehouses = (
  stored: UiTablePreference | undefined,   // ← UiTablePreference вместо TablePreferenceSchema
  defaults: WarehousesTableViewState,
): WarehousesTableViewState => {
  if (stored === undefined) return defaults;

  // ✅ Нормализация dateRange: из JSONB приходят ISO-строки,
  // HeaderFiltersState.dateRange — DateRange с Date.
  const raw = (stored.header_filters as HeaderFiltersState | undefined) ?? {};
  const headerFilters: HeaderFiltersState = {
    ...raw,
    dateRange: raw.dateRange
      ? {
        from: raw.dateRange.from
          ? new Date(raw.dateRange.from as unknown as string)
          : undefined,
        to: raw.dateRange.to
          ? new Date(raw.dateRange.to as unknown as string)
          : undefined,
      }
      : undefined,
  };

  return {
    columnStates: columnStatesFromStored<ColumnId>(
      stored.column_states,
      SORT_FILTER_COLUMNS,
    ),
    search: stored.search ?? "",
    page: stored.page ?? 1,
    pageSize: stored.page_size ?? 15,
    headerFilters,                     // ← добавить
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