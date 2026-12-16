// frontend/src/core/doctypes/doctypes.utils.ts
import { getDoctypesDoctypesGet } from "@/api/generated/doctypes/doctypes";
import type {
  DoctypeResponseSchema,
  SortOrder,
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
} from "./doctypes.constants";

export type { RecordLocation } from "@/lib/reusable/tableLocate.utils";

/** ✅ Расширение ответа бэкенда: поля вне сгенерированной схемы. */
export type DoctypeResponseWithNames = DoctypeResponseSchema & {
  domain_name?: string;
};

export interface DoctypesTableViewState {
  /** ✅ Generic ColumnId — типобезопасно (гайд п.10) */
  columnStates: ColumnStates<ColumnId>;
  search: string;
  page: number;
  pageSize: number;
}

/**
 * ✅ Omit "sort_by" | "sort_order" из базового типа (Orval сгенерировал их как
 *    undefined / отсутствуют), потом добавляем свои — с DoctypeSortOrder.
 */
export type DoctypesQueryFilters = Omit<
  NonNullable<Parameters<typeof getDoctypesDoctypesGet>[0]>,
  "skip" | "limit" | "sort_by" | "sort_order"
> & {
  domain_id?: string;
  is_active?: boolean;
  sort_by?: string;
  sort_order?: SortOrder;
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

// TODO №18: заменить внутренности на серверный эндпоинт GET /{doctype}/{id}/position
// (сигнатура сохраняется, Page.handleSaved не меняется)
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