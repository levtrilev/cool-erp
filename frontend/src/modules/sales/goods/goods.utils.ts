// frontend/src/modules/sales/goods/goods.utils.ts
import { listGoodsSalesGoodsGet } from "@/api/generated/sales-goods/sales-goods";
import {
  SalesGoodsSortField,
  type SalesGoodsResponseSchema,
  type TablePreferenceSchemaInput,
} from "@/api/generated/coolERP.schemas";
import {
  columnStatesToStored,
  columnStatesFromStored,
} from "@/lib/ui-preferences/tableColumnStates";
import type { ColumnStates } from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";
import type { HeaderFiltersState } from "@/lib/ui-preferences/useTableFilters";
import type { UiTablePreference } from "@/lib/ui-preferences/types";
import type { DateRange } from "@/lib/reusable/DateRange";
import {
  SORT_FILTER_COLUMNS,
  buildInitialColumnStates,
  type ColumnId,
} from "./goods.constants";

export interface GoodsTableViewState {
  /** ✅ Generic ColumnId — типобезопасно (гайд п.10) */
  columnStates: ColumnStates<ColumnId>;
  search: string;
  page: number;
  pageSize: number;
  headerFilters: HeaderFiltersState;   // ← добавить
}

export type GoodsQueryFilters = Omit<
  NonNullable<Parameters<typeof listGoodsSalesGoodsGet>[0]>,
  "skip" | "limit"
>;

export const GOODS_TABLE_DEFAULT_STATE: GoodsTableViewState = {
  columnStates: buildInitialColumnStates(),
  search: "",
  page: 1,
  pageSize: 15,
  headerFilters: {},                   // ← добавить
};

export const toStoredGoods = (
  state: GoodsTableViewState,
): TablePreferenceSchemaInput => ({     // ← Input вместо TablePreferenceSchema
  column_states: columnStatesToStored(state.columnStates),
  search: state.search,
  page: state.page,
  page_size: state.pageSize,
  header_filters: state.headerFilters as TablePreferenceSchemaInput["header_filters"],  // ← добавить
});

/**
 * ✅ DateRange требует from (может быть undefined, но поле обязательно).
 * Возвращаем DateRange | undefined, а не { from?: Date; to?: Date }.
 */
const normalizeRange = (
  range: DateRange | undefined,
): DateRange | undefined =>
  range
    ? {
      from: range.from
        ? new Date(range.from as unknown as string)
        : undefined,
      to: range.to
        ? new Date(range.to as unknown as string)
        : undefined,
    }
    : undefined;

export const fromStoredGoods = (
  stored: UiTablePreference | undefined,   // ← UiTablePreference вместо TablePreferenceSchema
  defaults: GoodsTableViewState,
): GoodsTableViewState => {
  if (stored === undefined) return defaults;

  // ✅ Нормализация dateRange: из JSONB приходят ISO-строки,
  // HeaderFiltersState.dateRange — DateRange с Date.
  const raw = (stored.header_filters as HeaderFiltersState | undefined) ?? {};
  const headerFilters: HeaderFiltersState = {
    ...raw,
    dateRange: normalizeRange(raw.dateRange),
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

/** ✅ Тип-расширение ответа с именами (гайд п.10). */
export type SalesGoodsResponseWithNames = SalesGoodsResponseSchema & {
  item_type_name?: string;
  author_name?: string;
  section_name?: string;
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

export const formatGoodsDate = (iso: string | null | undefined): string =>
  iso ? DATE_FORMATTER.format(new Date(iso)) : "—";

export const formatGoodsDateTime = (
  iso: string | null | undefined,
): string => (iso ? DATE_TIME_FORMATTER.format(new Date(iso)) : "—");

const formatGroupDate = (iso: string | null | undefined): string =>
  iso ? GROUP_DATE_FORMATTER.format(new Date(iso)) : "Без даты";

/**
 * ✅ Единая функция для Table/Cards (гайд п.16).
 * ✅ sortColumnId: ColumnId | null (гайд п.3, v2.6).
 * ✅ Сравнение через enum SalesGoodsSortField, не строкой (гайд п.9, п.16, v2.6).
 */
export const getGoodsGroupDate = (
  item: SalesGoodsResponseSchema,
  sortColumnId: ColumnId | null,
): string | null => {
  if (sortColumnId === SalesGoodsSortField.updated_at) {
    return formatGroupDate(item.updated_at);
  }
  if (sortColumnId === SalesGoodsSortField.doc_date) {
    return formatGroupDate(item.doc_date);
  }
  return null;
};