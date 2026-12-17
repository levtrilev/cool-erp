// frontend/src/core/tenants/tenants.utils.ts
import { readTenantsTenantsGet } from "@/api/generated/tenants/tenants";
import type {
  TenantResponseSchema,
  TablePreferenceSchema,
  TenantSortField,
  SortOrder,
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
} from "./tenants.constants";

export type { RecordLocation } from "@/lib/reusable/tableLocate.utils";

export interface TenantsTableViewState {
  /** ✅ Generic ColumnId — типобезопасно (гайд п.10) */
  columnStates: ColumnStates<ColumnId>;
  search: string;
  page: number;
  pageSize: number;
}

export type TenantsQueryFilters = {
  search?: string;
  is_active?: boolean;
  sort_by?: TenantSortField;
  sort_order?: SortOrder;
};

export const TENANTS_TABLE_DEFAULT_STATE: TenantsTableViewState = {
  columnStates: buildInitialColumnStates(),
  search: "",
  page: 1,
  pageSize: 15,
};

export const toStoredTenants = (
  state: TenantsTableViewState,
): TablePreferenceSchema => ({
  column_states: columnStatesToStored(state.columnStates),
  search: state.search,
  page: state.page,
  page_size: state.pageSize,
});

export const fromStoredTenants = (
  stored: TablePreferenceSchema | undefined,
  defaults: TenantsTableViewState,
): TenantsTableViewState => {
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
  filters: TenantsQueryFilters,
  pageSize: number,
): Promise<RecordLocation | null> =>
  locateRecordGeneric<TenantResponseSchema>({
    id,
    pageSize,
    fetchPage: ({ skip, limit }) =>
      readTenantsTenantsGet({ ...filters, skip, limit }),
  });