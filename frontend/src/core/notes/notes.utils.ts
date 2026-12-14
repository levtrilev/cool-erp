// frontend/src/core/notes/notes.utils.ts

import { getNotesNotesGet } from "@/api/generated/notes/notes";
import type { NoteResponseSchema } from "@/api/generated/coolERP.schemas";
import type { TablePreferenceSchema } from "@/api/generated/coolERP.schemas";
// ✅ NEW: generic-утилиты сериализации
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
} from "./notes.constants";

export type { RecordLocation } from "@/lib/reusable/tableLocate.utils";

export interface NotesTableViewState {
    columnStates: ColumnStates;
    search: string;
    page: number;
    pageSize: number;
}

export type NotesQueryFilters = Omit<
    NonNullable<Parameters<typeof getNotesNotesGet>[0]>,
    "skip" | "limit"
>;

export const NOTES_TABLE_DEFAULT_STATE: NotesTableViewState = {
    columnStates: buildInitialColumnStates(),
    search: "",
    page: 1,
    pageSize: 15,
};

export const toStoredNotes = (state: NotesTableViewState): TablePreferenceSchema => ({
    column_states: columnStatesToStored(state.columnStates),
    search: state.search,
    page: state.page,
    page_size: state.pageSize, 
});

export const fromStoredNotes = (
    stored: TablePreferenceSchema | undefined,
    defaults: NotesTableViewState,
): NotesTableViewState => {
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
    filters: NotesQueryFilters,
    pageSize: number,
): Promise<RecordLocation | null> =>
    locateRecordGeneric<NoteResponseSchema>({
        id,
        pageSize,
        fetchPage: ({ skip, limit }) =>
            getNotesNotesGet({ ...filters, skip, limit }),
    });