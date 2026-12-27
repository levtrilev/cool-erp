// frontend/src/core/notes_gl/notes.utils.ts
import { getNotesNotesGet } from "@/api/generated/notes/notes";
import {
  NoteSortField,
  type NoteResponseSchema,
  type TablePreferenceSchemaInput,
} from "@/api/generated/coolERP.schemas";
import {
  columnStatesToStored,
  columnStatesFromStored,
} from "@/lib/ui-preferences/tableColumnStates";
import type { ColumnStates } from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";
import type { HeaderFiltersState } from "@/lib/ui-preferences/useTableFilters";
import type { UiTablePreference } from "@/lib/ui-preferences/types";
import {
  SORT_FILTER_COLUMNS,
  buildInitialColumnStates,
  type ColumnId,
} from "./notes.constants";

export type NoteResponseWithNames = NoteResponseSchema & {
  author_name?: string;
  section_name?: string;
};

export interface NotesTableViewState {
  columnStates: ColumnStates<ColumnId>;
  search: string;
  page: number;
  pageSize: number;
  headerFilters: HeaderFiltersState;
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
  headerFilters: {},
};

export const toStoredNotes = (
  state: NotesTableViewState,
): TablePreferenceSchemaInput => ({
  column_states: columnStatesToStored(state.columnStates),
  search: state.search,
  page: state.page,
  page_size: state.pageSize,
  header_filters: state.headerFilters as TablePreferenceSchemaInput["header_filters"],
});

export const fromStoredNotes = (
  stored: UiTablePreference | undefined,
  defaults: NotesTableViewState,
): NotesTableViewState => {
  if (stored === undefined) return defaults;

  // ✅ header_filters приходят из JSONB как JSON: dateRange.from/to —
  // ISO-строки (Date сериализован в JSON.stringify при PATCH). Нормализуем
  // обратно в Date, чтобы startOfDay/endOfDay/format работали с Date, а не
  // со строкой (тип HeaderFiltersState.dateRange = DateRange с Date).
  const raw = (stored.header_filters as HeaderFiltersState | undefined) ?? {};
  const headerFilters: HeaderFiltersState = {
    ...raw,
    dateRange: raw.dateRange
      ? {
        from: raw.dateRange.from
          ? new Date(raw.dateRange.from as unknown as string)
          : undefined,
        to: raw.dateRange.to
          ? new Date(raw.dateRange.to as unknown as string)
          : undefined,
      }
      : undefined,
  };

  return {
    columnStates: columnStatesFromStored<ColumnId>(
      stored.column_states,
      SORT_FILTER_COLUMNS,
    ),
    search: stored.search ?? "",
    page: stored.page ?? 1,
    pageSize: stored.page_size ?? 15,
    headerFilters,
  };
};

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
  sortColumnId: ColumnId | null,
): string | null => {
  if (sortColumnId === NoteSortField.doc_date) {
    return formatGroupDate(item.doc_date);
  }
  if (sortColumnId === NoteSortField.updated_at) {
    return formatGroupDate(item.updated_at);
  }
  return null;
};