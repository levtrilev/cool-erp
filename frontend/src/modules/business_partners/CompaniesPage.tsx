// frontend/src/modules/business_partners/CompaniesPage.tsx
import { useCallback } from "react";
import { startOfDay, endOfDay } from "date-fns";
import { keepPreviousData } from "@tanstack/react-query";
import { useDocumentListPage } from "@/lib/document-form/useDocumentListPage";
import { DocumentListPage } from "@/lib/reusable/DocumentTable/DocumentListPage";
import {
  useListCompaniesBusinessPartnersCompaniesGet,
  useDeleteCompanyBusinessPartnersCompaniesCompanyIdDelete,
  useAcquireCompanyLockBusinessPartnersCompaniesCompanyIdLockPost,
  useReleaseCompanyLockBusinessPartnersCompaniesCompanyIdLockDelete,
  getCompanyPositionBusinessPartnersCompaniesCompanyIdPositionGet,
} from "@/api/generated/business-partners-companies/business-partners-companies";
import type { BpCompanyResponseSchema } from "@/api/generated/coolERP.schemas";
import { SortOrder } from "@/api/generated/coolERP.schemas";
import { CompaniesHeader } from "./CompaniesHeader";
import { CompaniesTable } from "./components/CompaniesTable";
import { CompaniesCards } from "./components/CompaniesCards";
import { EditCompanyModal } from "./EditCompanyModal";
import {
  COLUMNS,
  SORT_FIELD_BY_COLUMN,
  type ColumnId,
  type TableColumnId,
} from "./companies.constants";
import {
  type CompaniesQueryFilters,
  COMPANIES_TABLE_DEFAULT_STATE,
  toStoredCompanies,
  fromStoredCompanies,
} from "./companies.utils";

export function CompaniesPage() {
  const deleteMutation =
    useDeleteCompanyBusinessPartnersCompaniesCompanyIdDelete();
  const acquireLockMutation =
    useAcquireCompanyLockBusinessPartnersCompaniesCompanyIdLockPost();
  const releaseLockMutation =
    useReleaseCompanyLockBusinessPartnersCompaniesCompanyIdLockDelete();

  const list = useDocumentListPage<
    BpCompanyResponseSchema,
    CompaniesQueryFilters,
    ColumnId,
    TableColumnId
  >({
    tableKey: "companies",
    defaultState: COMPANIES_TABLE_DEFAULT_STATE,
    toStored: toStoredCompanies,
    fromStored: fromStoredCompanies,
    columns: COLUMNS,
    widthsKey: "companies-table-widths",

    useList: (params, options) =>
      useListCompaniesBusinessPartnersCompaniesGet(params, {
        query: {
          enabled: options.query.enabled,
          placeholderData: keepPreviousData,
        },
      }),
    buildQueryFilters: ({ search, sortBy, sortOrder, headerFilters }) => ({
      search: search || undefined,
      sort_by: sortBy ? SORT_FIELD_BY_COLUMN[sortBy] : undefined,
      sort_order: sortOrder
        ? sortOrder === "desc"
          ? SortOrder.desc
          : SortOrder.asc
        : undefined,
      filter_section_id: headerFilters.sectionId,
      filter_region_id: headerFilters.regionId,
      filter_is_customer:
        headerFilters.status === "customer" ? true : undefined,
      filter_is_supplier:
        headerFilters.status === "supplier" ? true : undefined,
      filter_updated_from: headerFilters.dateRange?.from
        ? startOfDay(headerFilters.dateRange.from).toISOString()
        : undefined,
      filter_updated_to: headerFilters.dateRange?.to
        ? endOfDay(headerFilters.dateRange.to).toISOString()
        : undefined,
    }),
    getPosition: (id, params) =>
      getCompanyPositionBusinessPartnersCompaniesCompanyIdPositionGet(
        id,
        params,
      ),

    entityName: "Компания",
    apiBaseUrl: "/api/v1/business-partners/companies",
    acquireLockFn: (args) =>
      acquireLockMutation.mutateAsync({ companyId: args.id }),
    releaseLockFn: (args) =>
      releaseLockMutation.mutateAsync({ companyId: args.id }),
    deleteFn: (args) =>
      deleteMutation.mutateAsync({ companyId: args.id }),
    deletePending: deleteMutation.isPending,

    invalidateKey: ["business-partners-companies"],
    savedTexts: { title: "Сохранено", entityLabel: "Компания" },
    deleteTexts: {
      deleted: "Компания удалена",
      locked423:
        "Компания заблокирована другим пользователем и не может быть удалена",
      genericError: "Не удалось удалить компанию",
    },
    emptyTexts: {
      noData: "Контрагентов пока нет",
      noMatch: "По вашему запросу ничего не найдено",
      noDataHint: "Как только появятся контрагенты, они отобразятся здесь",
      noMatchHint: "Попробуйте изменить параметры поиска или фильтры",
      resetLabel: "Сбросить фильтры",
    },
  });

  const renderHeader = useCallback(
    () => (
      <CompaniesHeader
        searchInput={list.searchInput}
        onSearchInputChange={list.setSearchInput}
        total={list.total}
        isLoading={list.isFetching}
        onRefresh={list.refetch}
        onCreate={list.openCreate}
        activeFiltersCount={list.totalActiveFilters}
        onResetFilters={list.resetAllFilters}
        onResetWidths={list.resetWidths}
        sortColumnId={list.sortColumnId}
        sortDirection={list.sortDirection}
        sectionIdFilter={list.headerFilters.sectionId}
        onSectionIdFilterChange={(v) => list.setFilter("sectionId", v)}
        regionIdFilter={list.headerFilters.regionId}
        onRegionIdFilterChange={(v) => list.setFilter("regionId", v)}
        statusFilter={list.headerFilters.status}
        onStatusFilterChange={(v) => list.setFilter("status", v)}
        dateRange={list.headerFilters.dateRange}
        onDateRangeChange={(r) => list.setFilter("dateRange", r)}
        isMobile={list.isMobile}
        filtersOpen={list.filtersOpen}
        onToggleFilters={() => list.setFiltersOpen((v) => !v)}
      />
    ),
    [list],
  );

  return (
    <DocumentListPage
      renderHeader={renderHeader}
      renderTable={() => (
        <CompaniesTable
          items={list.items}
          isFetching={list.isFetching}
          widths={list.widths}
          handleMouseDown={list.handleMouseDown}
          columnStates={list.columnStates}
          handleColumnChange={list.handleColumnChange}
          highlightedId={list.highlightedId}
          onEdit={list.openEdit}
          onCopy={list.openCopy}
          onDelete={list.setDeleteId}
          sortColumnId={list.sortColumnId}
          emptyState={list.emptyState}
        />
      )}
      renderCards={() => (
        <CompaniesCards
          items={list.items}
          isFetching={list.isFetching}
          highlightedId={list.highlightedId}
          onEdit={list.openEdit}
          onCopy={list.openCopy}
          onDelete={list.setDeleteId}
          sortColumnId={list.sortColumnId}
        />
      )}
      renderEditModal={() => (
        <EditCompanyModal
          open={list.isModalOpen}
          onOpenChange={list.handleModalClose}
          initialData={list.editingItem}
          onSaved={list.handleSaved}
          readOnly={list.readOnly}
          readOnlyReason={list.readOnlyReason}
        />
      )}
      renderCopyModal={() => (
        <EditCompanyModal
          key={`copy-${list.copyingItem?.id}`}
          open={list.isCopyOpen}
          onOpenChange={list.handleCopyModalClose}
          initialData={null}
          copyFromCompany={list.copyingItem}
          onSaved={list.handleSaved}
          readOnly={false}
        />
      )}
      isRestored={list.isRestored}
      isLoading={list.isLoading}
      isFetching={list.isFetching}
      isMobile={list.isMobile}
      itemsLength={list.items.length}
      emptyState={list.emptyState}
      page={list.page}
      pageSize={list.pageSize}
      total={list.total}
      jumpInput={list.jumpInput}
      onPageChange={list.setPage}
      onPageSizeChange={(val) =>
        list.setViewState((prev) => ({
          ...prev,
          pageSize: val,
          page: 1,
        }))
      }
      onJumpInputChange={list.setJumpInput}
      deleteId={list.deleteId}
      onDeleteIdChange={list.setDeleteId}
      onDelete={list.handleDelete}
      deletePending={list.deletePending}
      deleteDialogTitle="Удалить компанию?"
      deleteDialogDescription="Компания будет помечена как удалённая (мягкое удаление). Останется в БД для аудита, но перестанет отображаться в списках."
      isCopyOpen={list.isCopyOpen}

    />
  );
}