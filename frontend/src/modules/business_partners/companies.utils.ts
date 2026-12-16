// frontend/src/modules/business_partners/companies/companies.utils.ts
import { listCompaniesBusinessPartnersCompaniesGet } from "@/api/generated/business-partners-companies/business-partners-companies";
import type {
  BpCompanyResponseSchema,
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
} from "./companies.constants";

export type { RecordLocation } from "@/lib/reusable/tableLocate.utils";

export type CompanyResponseWithNames = BpCompanyResponseSchema & {
  section_name?: string;
  region_name?: string;
  doc_number?: string;
  doc_date?: string;
};

export interface CompaniesTableViewState {
  columnStates: ColumnStates<ColumnId>;
  search: string;
  page: number;
  pageSize: number;
}

export type CompaniesQueryFilters = Omit<
  NonNullable<Parameters<typeof listCompaniesBusinessPartnersCompaniesGet>[0]>,
  "skip" | "limit"
>;

export const COMPANIES_TABLE_DEFAULT_STATE: CompaniesTableViewState = {
  columnStates: buildInitialColumnStates(),
  search: "",
  page: 1,
  pageSize: 15,
};

export const toStoredCompanies = (
  state: CompaniesTableViewState,
): TablePreferenceSchema => ({
  column_states: columnStatesToStored(state.columnStates),
  search: state.search,
  page: state.page,
  page_size: state.pageSize,
});

export const fromStoredCompanies = (
  stored: TablePreferenceSchema | undefined,
  defaults: CompaniesTableViewState,
): CompaniesTableViewState => {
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

// TODO №18: заменить внутренности на серверный эндпоинт GET /{doctype}/{id}/position
// (сигнатура сохраняется, Page.handleSaved не меняется)
export const locateRecord = (
  id: string,
  filters: CompaniesQueryFilters,
  pageSize: number,
): Promise<RecordLocation | null> =>
  locateRecordGeneric<BpCompanyResponseSchema>({
    id,
    pageSize,
    fetchPage: ({ skip, limit }) =>
      listCompaniesBusinessPartnersCompaniesGet({ ...filters, skip, limit }),
  });

// ── Группировка по дате (гайд п.16, п.30.2) ─────────────────────────
const GROUP_DATE_FORMATTER = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

const formatGroupDate = (iso: string | null | undefined): string =>
  iso ? GROUP_DATE_FORMATTER.format(new Date(iso)) : "Без даты";

export const getCompanyGroupDate = (
  item: BpCompanyResponseSchema,
  sortColumnId: string | null,
): string | null => {
  if (sortColumnId === "updated_at") return formatGroupDate(item.updated_at);
  if (sortColumnId === "doc_date") {
    const withNames = item as CompanyResponseWithNames;
    return formatGroupDate(withNames.doc_date);
  }
  return null;
};