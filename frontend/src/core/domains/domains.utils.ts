// frontend/src/core/domains/domains.utils.ts
import { getDomainsDomainsGet } from "@/api/generated/domains/domains";
import type { DomainResponseSchema, TablePreferenceSchema } from "@/api/generated/coolERP.schemas";
import { columnStatesToStored, columnStatesFromStored } from "@/lib/ui-preferences/tableColumnStates";
import type { ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import { locateRecord as locateRecordGeneric, type RecordLocation } from "@/lib/reusable/tableLocate.utils";
import { SORT_FILTER_COLUMNS, buildInitialColumnStates } from "./domains.constants";

export type { RecordLocation } from "@/lib/reusable/tableLocate.utils";

export interface DomainsTableViewState {
    columnStates: ColumnStates;
    search: string;
    page: number;
    pageSize: number;
}

export type DomainsQueryFilters = Omit<
    NonNullable<Parameters<typeof getDomainsDomainsGet>[0]>,
    "skip" | "limit"
>;

export const DOMAINS_TABLE_DEFAULT_STATE: DomainsTableViewState = {
    columnStates: buildInitialColumnStates(),
    search: "",
    page: 1,
    pageSize: 15,
};

export const toStoredDomains = (state: DomainsTableViewState): TablePreferenceSchema => ({
    column_states: columnStatesToStored(state.columnStates),
    search: state.search,
    page: state.page,
    page_size: state.pageSize,
});

export const fromStoredDomains = (
    stored: TablePreferenceSchema | undefined,
    defaults: DomainsTableViewState,
): DomainsTableViewState => {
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
    filters: DomainsQueryFilters,
    pageSize: number,
): Promise<RecordLocation | null> =>
    locateRecordGeneric<DomainResponseSchema>({
        id,
        pageSize,
        fetchPage: ({ skip, limit }) =>
            getDomainsDomainsGet({ ...filters, skip, limit }),
    });