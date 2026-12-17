// frontend/src/modules/sales/item_types/item-types.utils.ts
import { getSalesItemTypesSalesItemTypesGet } from "@/api/generated/sales-item-types/sales-item-types";
import type {
  SalesItemTypeResponseSchema,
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
} from "./item-types.constants";

export type { RecordLocation } from "@/lib/reusable/tableLocate.utils";

export interface ItemTypesTableViewState {
  /** ✅ Generic ColumnId — типобезопасно (гайд п.10) */
  columnStates: ColumnStates<ColumnId>;
  search: string;
  page: number;
  pageSize: number;
}

export type ItemTypesQueryFilters = Omit<
  NonNullable<Parameters<typeof getSalesItemTypesSalesItemTypesGet>[0]>,
  "skip" | "limit"
>;

export const ITEM_TYPES_TABLE_DEFAULT_STATE: ItemTypesTableViewState = {
  columnStates: buildInitialColumnStates(),
  search: "",
  page: 1,
  pageSize: 15,
};

export const toStoredItemTypes = (
  state: ItemTypesTableViewState,
): TablePreferenceSchema => ({
  column_states: columnStatesToStored(state.columnStates),
  search: state.search,
  page: state.page,
  page_size: state.pageSize,
});

export const fromStoredItemTypes = (
  stored: TablePreferenceSchema | undefined,
  defaults: ItemTypesTableViewState,
): ItemTypesTableViewState => {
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
  filters: ItemTypesQueryFilters,
  pageSize: number,
): Promise<RecordLocation | null> =>
  locateRecordGeneric<SalesItemTypeResponseSchema>({
    id,
    pageSize,
    fetchPage: ({ skip, limit }) =>
      getSalesItemTypesSalesItemTypesGet({ ...filters, skip, limit }),
  });

/** ✅ Тип-расширение ответа с именами (гайд п.10). */
export type SalesItemTypeResponseWithNames = SalesItemTypeResponseSchema & {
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

export const formatItemTypeDate = (iso: string | null | undefined): string =>
  iso ? DATE_FORMATTER.format(new Date(iso)) : "—";

export const formatItemTypeDateTime = (
  iso: string | null | undefined,
): string => (iso ? DATE_TIME_FORMATTER.format(new Date(iso)) : "—");

const formatGroupDate = (iso: string | null | undefined): string =>
  iso ? GROUP_DATE_FORMATTER.format(new Date(iso)) : "Без даты";

/**
 * ✅ Единая функция для Table/Cards (гайд п.16).
 * Гейтинг по активной сортировке: если sortColumnId не дата — возвращает null.
 */
export const getItemTypeGroupDate = (
  item: SalesItemTypeResponseSchema,
  sortColumnId: string | null,
): string | null => {
  if (sortColumnId === "updated_at") return formatGroupDate(item.updated_at);
  return null;
};