// frontend/src/core/notes/notes.utils.ts
import { getNotesNotesGet } from "@/api/generated/notes/notes";
import type {
    NoteResponseSchema,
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
} from "./notes.constants";

export type { RecordLocation } from "@/lib/reusable/tableLocate.utils";

export type NoteResponseWithNames = NoteResponseSchema & {
    author_name?: string;
    section_name?: string;
};

export interface NotesTableViewState {
    columnStates: ColumnStates<ColumnId>;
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

export const toStoredNotes = (
    state: NotesTableViewState,
): TablePreferenceSchema => ({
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
    filters: NotesQueryFilters,
    pageSize: number,
): Promise<RecordLocation | null> =>
    locateRecordGeneric<NoteResponseSchema>({
        id,
        pageSize,
        fetchPage: ({ skip, limit }) =>
            getNotesNotesGet({ ...filters, skip, limit }),
    });

// ── Группировка по дате (гайд п.16, п.30.2) ─────────────────────────
const GROUP_DATE_FORMATTER = new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
});

const formatGroupDate = (iso: string | null | undefined): string =>
    iso ? GROUP_DATE_FORMATTER.format(new Date(iso)) : "Без даты";

export const getNoteGroupDate = (
    item: NoteResponseSchema,
    sortColumnId: string | null,
): string | null => {
    if (sortColumnId === "doc_date") return formatGroupDate(item.doc_date);
    if (sortColumnId === "updated_at") return formatGroupDate(item.updated_at);
    return null;
};