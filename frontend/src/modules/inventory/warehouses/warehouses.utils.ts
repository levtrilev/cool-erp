// frontend/src/modules/inventory/warehouses/warehouses.utils.ts
import { listWarehousesInventoryWarehousesGet } from "@/api/generated/inventory-warehouses/inventory-warehouses";
import type { InvWarehouseResponseSchema, TablePreferenceSchema } from "@/api/generated/coolERP.schemas";
import {
    columnStatesToStored,
    columnStatesFromStored,
} from "@/lib/ui-preferences/tableColumnStates";
import type { ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import {
    locateRecord as locateRecordGeneric,
    type RecordLocation,
} from "@/lib/reusable/tableLocate.utils";
import { SORT_FILTER_COLUMNS, buildInitialColumnStates } from "./warehouses.constants";

export type { RecordLocation } from "@/lib/reusable/tableLocate.utils";

export interface WarehousesTableViewState {
    columnStates: ColumnStates;
    search: string;
    page: number;
    pageSize: number; 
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
};

export const toStoredWarehouses = (state: WarehousesTableViewState): TablePreferenceSchema => ({
    column_states: columnStatesToStored(state.columnStates),
    search: state.search,
    page: state.page,
    page_size: state.pageSize,
    
});

export const fromStoredWarehouses = (
    stored: TablePreferenceSchema | undefined,
    defaults: WarehousesTableViewState,
): WarehousesTableViewState => {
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
    filters: WarehousesQueryFilters,
    pageSize: number,
): Promise<RecordLocation | null> =>
    locateRecordGeneric<InvWarehouseResponseSchema>({
        id,
        pageSize,
        fetchPage: ({ skip, limit }) =>
            listWarehousesInventoryWarehousesGet({ ...filters, skip, limit }),
    });
