// frontend/src/core/users/users.utils.ts
import type { TablePreferenceSchema } from "@/api/generated/coolERP.schemas";
import {
  columnStatesToStored,
  columnStatesFromStored,
} from "@/lib/ui-preferences/tableColumnStates";
import type { ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import {
  locateRecord as locateRecordGeneric,
  type RecordLocation,
} from "@/lib/reusable/tableLocate.utils";
import { readUsersUsersGet } from "@/api/generated/users/users";
import type { UserResponseSchema, SortOrder } from "@/api/generated/coolERP.schemas";
import {
  SORT_FILTER_COLUMNS,
  buildInitialColumnStates,
  type ColumnId,
} from "./users.constants";

export type { RecordLocation } from "@/lib/reusable/tableLocate.utils";

export interface UsersTableViewState {
  /** ✅ Generic ColumnId — типобезопасно (гайд п.10) */
  columnStates: ColumnStates<ColumnId>;
  search: string;
  page: number;
  pageSize: number;
}

/** ✅ Расширяем Orval-тип без `as any` (гайд п.10). */
export type UsersQueryFilters = NonNullable<
  Parameters<typeof readUsersUsersGet>[0]
> & {
  sort_by?: string;
  sort_order?: SortOrder;
  filter_role?: string;
};

export const USERS_TABLE_DEFAULT_STATE: UsersTableViewState = {
  columnStates: buildInitialColumnStates(),
  search: "",
  page: 1,
  pageSize: 15,
};

export const toStoredUsers = (
  state: UsersTableViewState,
): TablePreferenceSchema => ({
  column_states: columnStatesToStored(state.columnStates),
  search: state.search,
  page: state.page,
  page_size: state.pageSize,
});

export const fromStoredUsers = (
  stored: TablePreferenceSchema | undefined,
  defaults: UsersTableViewState,
): UsersTableViewState => {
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
  filters: UsersQueryFilters,
  pageSize: number,
): Promise<RecordLocation | null> =>
  locateRecordGeneric<UserResponseSchema>({
    id,
    pageSize,
    fetchPage: ({ skip, limit }) =>
      readUsersUsersGet({ ...filters, skip, limit }),
  });