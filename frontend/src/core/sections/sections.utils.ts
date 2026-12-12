// frontend/src/core/sections/sections.utils.ts
import { getSectionsSectionsGet } from "@/api/generated/sections/sections";
import type { SectionResponseSchema, TablePreferenceSchema, GetSectionsSectionsGetParams } from "@/api/generated/coolERP.schemas"; // ✅
import { columnStatesToStored, columnStatesFromStored } from "@/lib/ui-preferences/tableColumnStates";
import type { ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import { locateRecord as locateRecordGeneric, type RecordLocation } from "@/lib/reusable/tableLocate.utils";
import { SORT_FILTER_COLUMNS, buildInitialColumnStates } from "./sections.constants";

export type { RecordLocation } from "@/lib/reusable/tableLocate.utils";

export interface SectionsTableViewState {
  columnStates: ColumnStates;
  search: string;
  page: number;
  pageSize: number;
}

// ✅ Типизируем на основе Orval-параметров, исключая skip/limit
export type SectionsQueryFilters = Omit<GetSectionsSectionsGetParams, "skip" | "limit">;

export const SECTIONS_TABLE_DEFAULT_STATE: SectionsTableViewState = {
  columnStates: buildInitialColumnStates(),
  search: "",
  page: 1,
  pageSize: 15,
};

export const toStoredSections = (state: SectionsTableViewState): TablePreferenceSchema => ({
  column_states: columnStatesToStored(state.columnStates),
  search: state.search,
  page: state.page,
  page_size: state.pageSize,
});

export const fromStoredSections = (
  stored: TablePreferenceSchema | undefined,
  defaults: SectionsTableViewState,
): SectionsTableViewState => {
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
  filters: SectionsQueryFilters,
  pageSize: number,
): Promise<RecordLocation | null> =>
  locateRecordGeneric<SectionResponseSchema>({
    id,
    pageSize,
    fetchPage: ({ skip, limit }) => getSectionsSectionsGet({ ...filters, skip, limit }),
  });