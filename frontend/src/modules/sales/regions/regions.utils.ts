// frontend/src/modules/sales/regions/regions.utils.ts
import { listRegionsSalesRegionsGet } from "@/api/generated/sales-regions/sales-regions";
import {
  SalesRegionSortField,
  type SalesRegionResponseSchema,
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
} from "./regions.constants";

export interface RegionsTableViewState {
  /** ✅ Generic ColumnId — типобезопасно (гайд п.10) */
  columnStates: ColumnStates<ColumnId>;
  search: string;
  page: number;
  pageSize: number;
  headerFilters: HeaderFiltersState;   // ← добавить
}

export type RegionsQueryFilters = Omit<
  NonNullable<Parameters<typeof listRegionsSalesRegionsGet>[0]>,
  "skip" | "limit"
>;

export const REGIONS_TABLE_DEFAULT_STATE: RegionsTableViewState = {
  columnStates: buildInitialColumnStates(),
  search: "",
  page: 1,
  pageSize: 15,
  headerFilters: {},                   // ← добавить
};

export const toStoredRegions = (
  state: RegionsTableViewState,
): TablePreferenceSchemaInput => ({     // ← Input вместо TablePreferenceSchema
  column_states: columnStatesToStored(state.columnStates),
  search: state.search,
  page: state.page,
  page_size: state.pageSize,
  header_filters: state.headerFilters as TablePreferenceSchemaInput["header_filters"],  // ← добавить
});

export const fromStoredRegions = (
  stored: UiTablePreference | undefined,   // ← UiTablePreference вместо TablePreferenceSchema
  defaults: RegionsTableViewState,
): RegionsTableViewState => {
  if (stored === undefined) return defaults;

  // ✅ Нормализация dateRange: из JSONB приходят ISO-строки,
  // HeaderFiltersState.dateRange — DateRange с Date.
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
    // ✅ Явный generic ColumnId — иначе TS выведет TId как первый id массива (гайд п.10)
    columnStates: columnStatesFromStored<ColumnId>(
      stored.column_states,
      SORT_FILTER_COLUMNS,
    ),
    search: stored.search ?? "",
    page: stored.page ?? 1,
    pageSize: stored.page_size ?? 15,
    headerFilters,                     // ← добавить
  };
};

// ── Группировка по дате (гайд п.16, п.30.2) ─────────────────────────
// ✅ Intl.DateTimeFormat — module-level (не создаётся на каждый вызов)
const GROUP_DATE_FORMATTER = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

const DATE_FORMATTER = new Intl.DateTimeFormat("ru-RU");
const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("ru-RU", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export const formatRegionDate = (iso: string | null | undefined): string =>
  iso ? DATE_FORMATTER.format(new Date(iso)) : "—";

export const formatRegionDateTime = (iso: string | null | undefined): string =>
  iso ? DATE_TIME_FORMATTER.format(new Date(iso)) : "—";

const formatGroupDate = (iso: string | null | undefined): string =>
  iso ? GROUP_DATE_FORMATTER.format(new Date(iso)) : "Без даты";

/**
 * ✅ Единая функция для Table/Cards (гайд п.16).
 * ✅ sortColumnId: ColumnId | null (гайд п.3, v2.6).
 * ✅ Сравнение через enum SalesRegionSortField, не строкой (гайд п.9, п.16, v2.6).
 * Гейтинг по активной сортировке: если sortColumnId не дата — возвращает null.
 */
export const getRegionGroupDate = (
  item: SalesRegionResponseSchema,
  sortColumnId: ColumnId | null,
): string | null => {
  if (sortColumnId === SalesRegionSortField.updated_at) {
    return formatGroupDate(item.updated_at);
  }
  return null;
};