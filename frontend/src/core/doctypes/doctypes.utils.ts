// frontend/src/core/doctypes/doctypes.utils.ts
import { getDoctypesDoctypesGet } from "@/api/generated/doctypes/doctypes";
import type {
  DoctypeResponseSchema,
  SortOrder,                      // ✅ импорт enum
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
import { SORT_FILTER_COLUMNS, buildInitialColumnStates } from "./doctypes.constants";

export type { RecordLocation } from "@/lib/reusable/tableLocate.utils";

/** ✅ Расширение ответа бэкенда: поля вне сгенерированной схемы. */
export type DoctypeResponseWithNames = DoctypeResponseSchema & {
  domain_name?: string;
};

export interface DoctypesTableViewState {
  columnStates: ColumnStates;
  search: string;
  page: number;
  pageSize: number;
}

/**
 * ✅ Omit "sort_by" | "sort_order" из базового типа (Orval сгенерировал их как
 *    undefined / отсутствуют), потом добавляем свои — с SortOrder.
 */
export type DoctypesQueryFilters = Omit<
  NonNullable<Parameters<typeof getDoctypesDoctypesGet>[0]>,
  "skip" | "limit" | "sort_by" | "sort_order"
> & {
  domain_id?: string;
  is_active?: boolean;
  sort_by?: string;
  sort_order?: SortOrder;         // ✅ enum, как ждёт бэкенд
};

export const DOCTYPES_TABLE_DEFAULT_STATE: DoctypesTableViewState = {
  columnStates: buildInitialColumnStates(),
  search: "",
  page: 1,
  pageSize: 15,
};

export const toStoredDoctypes = (
  state: DoctypesTableViewState,
): TablePreferenceSchema => ({
  column_states: columnStatesToStored(state.columnStates),
  search: state.search,
  page: state.page,
  page_size: state.pageSize,
});

export const fromStoredDoctypes = (
  stored: TablePreferenceSchema | undefined,
  defaults: DoctypesTableViewState,
): DoctypesTableViewState => {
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
  filters: DoctypesQueryFilters,
  pageSize: number,
): Promise<RecordLocation | null> =>
  locateRecordGeneric<DoctypeResponseSchema>({
    id,
    pageSize,
    fetchPage: ({ skip, limit }) =>
      getDoctypesDoctypesGet({ ...filters, skip, limit }),
  });