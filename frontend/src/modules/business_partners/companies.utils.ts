// frontend/src/modules/business_partners/companies.utils.ts
import { listCompaniesBusinessPartnersCompaniesGet } from "@/api/generated/business-partners-companies/business-partners-companies";
import {
  BpCompanySortField,
  type BpCompanyResponseSchema,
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
} from "./companies.constants";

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
  sortColumnId: ColumnId | null,
): string | null => {
  if (sortColumnId === BpCompanySortField.updated_at) {
    return formatGroupDate(item.updated_at);
  }
  return null;
};