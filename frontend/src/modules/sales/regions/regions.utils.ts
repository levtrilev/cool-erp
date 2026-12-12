import { listRegionsSalesRegionsGet } from "@/api/generated/sales-regions/sales-regions";
import type { SalesRegionResponseSchema, TablePreferenceSchema } from "@/api/generated/coolERP.schemas";
import { columnStatesToStored, columnStatesFromStored } from "@/lib/ui-preferences/tableColumnStates";
import type { ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import { locateRecord as locateRecordGeneric, type RecordLocation } from "@/lib/reusable/tableLocate.utils";
import { SORT_FILTER_COLUMNS, buildInitialColumnStates } from "./regions.constants";

export type { RecordLocation } from "@/lib/reusable/tableLocate.utils";

export interface RegionsTableViewState {
  columnStates: ColumnStates;
  search: string;
  page: number;
  pageSize: number;
}

export type RegionsQueryFilters = Omit<
  NonNullable<Parameters<typeof listRegionsSalesRegionsGet>[0]>,
  "skip" | "limit"
>;

export const REGIONS_TABLE_DEFAULT_STATE: RegionsTableViewState = {
  columnStates: buildInitialColumnStates(),
  search: "",
  page: 1,
  pageSize: 15,
};

export const toStoredRegions = (state: RegionsTableViewState): TablePreferenceSchema => ({
  column_states: columnStatesToStored(state.columnStates),
  search: state.search,
  page: state.page,
  page_size: state.pageSize,
});

export const fromStoredRegions = (
  stored: TablePreferenceSchema | undefined,
  defaults: RegionsTableViewState,
): RegionsTableViewState => {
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
  filters: RegionsQueryFilters,
  pageSize: number,
): Promise<RecordLocation | null> =>
  locateRecordGeneric<SalesRegionResponseSchema>({
    id,
    pageSize,
    fetchPage: ({ skip, limit }) =>
      listRegionsSalesRegionsGet({ ...filters, skip, limit }),
  });