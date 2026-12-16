// frontend/src/core/roles/roles.utils.ts
import { getRolesRolesGet } from "@/api/generated/roles/roles";
import type {
  RoleResponseSchema,
  TablePreferenceSchema,
  GetRolesRolesGetParams,
  UserResponseSchema,
} from "@/api/generated/coolERP.schemas";
import type { ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import {
  columnStatesToStored,
  columnStatesFromStored,
} from "@/lib/ui-preferences/tableColumnStates";
import {
  locateRecord as locateRecordGeneric,
  type RecordLocation,
} from "@/lib/reusable/tableLocate.utils";
import {
  SORT_FILTER_COLUMNS,
  buildInitialColumnStates,
  type ColumnId,
} from "./roles.constants";

export type { RecordLocation } from "@/lib/reusable/tableLocate.utils";

export type RoleResponseWithNames = RoleResponseSchema & {
  tenant_name?: string;
};

/** ✅ Тип-расширение пользователя с role_ids (бэкенд возвращает, Orval не содержит). */
export type UserResponseWithRoles = UserResponseSchema & {
  role_ids?: string[];
};

/** ✅ UI-тип пользователя для EditRoleModal / UsersTab (минимальный контракт). */
export type UserWithRoles = {
  id: string;
  name: string;
  email?: string | null;
  role_ids?: string[];
};

export interface RolesTableViewState {
  columnStates: ColumnStates<ColumnId>;
  search: string;
  page: number;
  pageSize: number;
}

export type RolesQueryFilters = Omit<
  NonNullable<GetRolesRolesGetParams>,
  "skip" | "limit"
>;

export const ROLES_TABLE_DEFAULT_STATE: RolesTableViewState = {
  columnStates: buildInitialColumnStates(),
  search: "",
  page: 1,
  pageSize: 15,
};

export const toStoredRoles = (
  state: RolesTableViewState,
): TablePreferenceSchema => ({
  column_states: columnStatesToStored(state.columnStates),
  search: state.search,
  page: state.page,
  page_size: state.pageSize,
});

export const fromStoredRoles = (
  stored: TablePreferenceSchema | undefined,
  defaults: RolesTableViewState,
): RolesTableViewState => {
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

export const locateRecord = (
  id: string,
  filters: RolesQueryFilters,
  pageSize: number,
): Promise<RecordLocation | null> =>
  locateRecordGeneric<RoleResponseSchema>({
    id,
    pageSize,
    fetchPage: ({ skip, limit }) =>
      getRolesRolesGet({ ...filters, skip, limit }),
  });