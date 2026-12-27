// frontend/src/modules/sales/regions/RegionsPage.tsx
import { useCallback } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { useDocumentListPage } from "@/lib/document-form/useDocumentListPage";
import { DocumentListPage } from "@/lib/reusable/DocumentTable/DocumentListPage";
import {
  useListRegionsSalesRegionsGet,
  useDeleteRegionSalesRegionsRegionIdDelete,
  useAcquireRegionLockSalesRegionsRegionIdLockPost,
  useReleaseRegionLockSalesRegionsRegionIdLockDelete,
  getRegionPositionSalesRegionsRegionIdPositionGet,
} from "@/api/generated/sales-regions/sales-regions";
import type { SalesRegionResponseSchema } from "@/api/generated/coolERP.schemas";
import { SortOrder } from "@/api/generated/coolERP.schemas";
import { RegionsHeader } from "./RegionsHeader";
import { RegionsTable } from "./components/RegionsTable";
import { RegionsCards } from "./components/RegionsCards";
import { EditRegionModal } from "./EditRegionModal";
import {
  COLUMNS,
  SORT_FIELD_BY_COLUMN,
  type ColumnId,
  type TableColumnId,
} from "./regions.constants";
import {
  type RegionsQueryFilters,
  REGIONS_TABLE_DEFAULT_STATE,
  toStoredRegions,
  fromStoredRegions,
} from "./regions.utils";

export function RegionsPage() {
  const deleteMutation = useDeleteRegionSalesRegionsRegionIdDelete();
  const acquireLockMutation =
    useAcquireRegionLockSalesRegionsRegionIdLockPost();
  const releaseLockMutation =
    useReleaseRegionLockSalesRegionsRegionIdLockDelete();

  const list = useDocumentListPage<
    SalesRegionResponseSchema,
    RegionsQueryFilters,
    ColumnId,
    TableColumnId
  >({
    tableKey: "regions",
    defaultState: REGIONS_TABLE_DEFAULT_STATE,
    toStored: toStoredRegions,
    fromStored: fromStoredRegions,
    columns: COLUMNS,
    widthsKey: "regions-table-widths",

    useList: (params, options) =>
      useListRegionsSalesRegionsGet(params, {
        query: {
          enabled: options.query.enabled,
          placeholderData: keepPreviousData,
        },
      }),
    buildQueryFilters: ({ search, sortBy, sortOrder }) => ({
      search: search || undefined,
      sort_by: sortBy ? SORT_FIELD_BY_COLUMN[sortBy] : undefined,
      sort_order: sortOrder
        ? sortOrder === "desc"
          ? SortOrder.desc
          : SortOrder.asc
        : undefined,
    }),
    getPosition: (id, params) =>
      getRegionPositionSalesRegionsRegionIdPositionGet(id, params),

    entityName: "Регион",
    apiBaseUrl: "/api/v1/sales/regions",
    acquireLockFn: (args) =>
      acquireLockMutation.mutateAsync({ regionId: args.id }),
    releaseLockFn: (args) =>
      releaseLockMutation.mutateAsync({ regionId: args.id }),
    deleteFn: (args) =>
      deleteMutation.mutateAsync({ regionId: args.id }),
    deletePending: deleteMutation.isPending,

    invalidateKey: ["sales-regions"],
    savedTexts: { title: "Сохранено", entityLabel: "Регион" },
    deleteTexts: {
      deleted: "Регион удалён",
      locked423:
        "Регион заблокирован другим пользователем и не может быть удалён",
      genericError: "Не удалось удалить регион",
    },
    emptyTexts: {
      noData: "Регионов пока нет",
      noMatch: "По вашему запросу ничего не найдено",
      noDataHint: "Как только появятся регионы, они отобразятся здесь",
      noMatchHint: "Попробуйте изменить параметры поиска или фильтры",
      resetLabel: "Сбросить фильтры",
    },
  });

  const renderHeader = useCallback(
    () => (
      <RegionsHeader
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
        <RegionsTable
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
        <RegionsCards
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
        <EditRegionModal
          open={list.isModalOpen}
          onOpenChange={list.handleModalClose}
          initialData={list.editingItem}
          onSaved={list.handleSaved}
          readOnly={list.readOnly}
          readOnlyReason={list.readOnlyReason}
        />
      )}
      renderCopyModal={() => (
        <EditRegionModal
          key={`copy-${list.copyingItem?.id}`}
          open={list.isCopyOpen}
          onOpenChange={list.handleCopyModalClose}
          initialData={null}
          copyFromRegion={list.copyingItem}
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
      deleteDialogTitle="Удалить регион?"
      deleteDialogDescription="Регион будет помечен как удалённый (мягкое удаление). Останется в БД для аудита, но перестанет отображаться в списках."
      isCopyOpen={list.isCopyOpen}
    />
  );
}