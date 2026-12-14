// frontend/src/modules/sales/goods/goods.utils.ts
import { listGoodsSalesGoodsGet } from "@/api/generated/sales-goods/sales-goods";
import type {
  SalesGoodsResponseSchema,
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
  GOODS_SORT_FILTER_COLUMNS,
  buildInitialColumnStates,
} from "./goods.constants";

export type { RecordLocation } from "@/lib/reusable/tableLocate.utils";

export interface GoodsTableViewState {
  columnStates: ColumnStates;
  search: string;
  page: number;
  pageSize: number;
}

export type GoodsQueryFilters = Omit<
  NonNullable<Parameters<typeof listGoodsSalesGoodsGet>[0]>,
  "skip" | "limit"
>;

export const GOODS_TABLE_DEFAULT_STATE: GoodsTableViewState = {
  columnStates: buildInitialColumnStates(),
  search: "",
  page: 1,
  pageSize: 15,
};

export const toStoredGoods = (
  state: GoodsTableViewState,
): TablePreferenceSchema => ({
  column_states: columnStatesToStored(state.columnStates),
  search: state.search,
  page: state.page,
  page_size: state.pageSize,
});

export const fromStoredGoods = (
  stored: TablePreferenceSchema | undefined,
  defaults: GoodsTableViewState,
): GoodsTableViewState => {
  if (stored === undefined) return defaults;
  return {
    columnStates: columnStatesFromStored(
      stored.column_states,
      GOODS_SORT_FILTER_COLUMNS,
    ),
    search: stored.search ?? "",
    page: stored.page ?? 1,
    pageSize: stored.page_size ?? 15,
  };
};

export const locateRecord = (
  id: string,
  filters: GoodsQueryFilters,
  pageSize: number,
): Promise<RecordLocation | null> =>
  locateRecordGeneric<SalesGoodsResponseSchema>({
    id,
    pageSize,
    fetchPage: ({ skip, limit }) =>
      listGoodsSalesGoodsGet({ ...filters, skip, limit }),
  });