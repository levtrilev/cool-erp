// frontend/src/modules/sales/item_types/item-types.utils.ts
import { getSalesItemTypesSalesItemTypesGet } from "@/api/generated/sales-item-types/sales-item-types";
import type { SalesItemTypeResponseSchema, TablePreferenceSchema } from "@/api/generated/coolERP.schemas";
import { columnStatesToStored, columnStatesFromStored } from "@/lib/ui-preferences/tableColumnStates";
import type { ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import { locateRecord as locateRecordGeneric, type RecordLocation } from "@/lib/reusable/tableLocate.utils";
import { ITEM_TYPES_SORT_COLUMNS, buildInitialColumnStates } from "./item-types.constants";

export type { RecordLocation } from "@/lib/reusable/tableLocate.utils";

export interface ItemTypesTableViewState {
  columnStates: ColumnStates;
  search: string;
  page: number;
  pageSize: number; // ✅ Добавили pageSize
}

export type ItemTypesQueryFilters = Omit<
  NonNullable<Parameters<typeof getSalesItemTypesSalesItemTypesGet>[0]>,
  "skip" | "limit"
>;

export const ITEM_TYPES_TABLE_DEFAULT_STATE: ItemTypesTableViewState = {
  columnStates: buildInitialColumnStates(),
  search: "",
  page: 1,
  pageSize: 15, // ✅ Дефолт
};

export const toStoredItemTypes = (state: ItemTypesTableViewState): TablePreferenceSchema => ({
  column_states: columnStatesToStored(state.columnStates),
  search: state.search,
  page: state.page,
  page_size: state.pageSize,
});

export const fromStoredItemTypes = (
  stored: TablePreferenceSchema | undefined,
  defaults: ItemTypesTableViewState,
): ItemTypesTableViewState => {
  if (stored === undefined) return defaults;
  return {
    columnStates: columnStatesFromStored(stored.column_states, ITEM_TYPES_SORT_COLUMNS),
    search: stored.search ?? "",
    page: stored.page ?? 1,
    pageSize: stored.page_size ?? 15,
  };
};

export const locateRecord = (
  id: string,
  filters: ItemTypesQueryFilters,
  pageSize: number,
): Promise<RecordLocation | null> =>
  locateRecordGeneric<SalesItemTypeResponseSchema>({
    id,
    pageSize,
    fetchPage: ({ skip, limit }) =>
      getSalesItemTypesSalesItemTypesGet({ ...filters, skip, limit }),
  });