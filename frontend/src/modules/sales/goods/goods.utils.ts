// frontend/src/modules/sales/goods/goods.utils.ts
import { listGoodsSalesGoodsGet } from "@/api/generated/sales-goods/sales-goods";
import {
  SalesGoodsSortField,
  type SalesGoodsResponseSchema,
  type TablePreferenceSchema,
} from "@/api/generated/coolERP.schemas";
import {
  columnStatesToStored,
  columnStatesFromStored,
} from "@/lib/ui-preferences/tableColumnStates_d";
import type { ColumnStates } from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";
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
};

export const toStoredGoods = (
  state: GoodsTableViewState,
): TablePreferenceSchema => ({
  column_states: columnStatesToStored(state.columnStates),
  search: state.search,
  page: state.page,
  page_size: state.pageSize,
});

export const fromStoredGoods = (
  stored: TablePreferenceSchema | undefined,
  defaults: GoodsTableViewState,
): GoodsTableViewState => {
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