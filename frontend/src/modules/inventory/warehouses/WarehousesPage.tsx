// frontend/src/modules/inventory/warehouses/WarehousesPage.tsx
import { useCallback } from "react";
import { startOfDay, endOfDay } from "date-fns";
import { keepPreviousData } from "@tanstack/react-query";
import { useDocumentListPage } from "@/lib/document-form/useDocumentListPage";
import { DocumentListPage } from "@/lib/reusable/DocumentTable/DocumentListPage";
import { useOpenDocumentFromQuery } from "@/lib/document-form/useOpenDocumentFromQuery";
import {
  useListWarehousesInventoryWarehousesGet,
  useDeleteWarehouseInventoryWarehousesWarehouseIdDelete,
  useAcquireWarehouseLockInventoryWarehousesWarehouseIdLockPost,
  useReleaseWarehouseLockInventoryWarehousesWarehouseIdLockDelete,
  getWarehousePositionInventoryWarehousesWarehouseIdPositionGet,
  getWarehouseInventoryWarehousesWarehouseIdGet,
} from "@/api/generated/inventory-warehouses/inventory-warehouses";
import type { InvWarehouseResponseSchema } from "@/api/generated/coolERP.schemas";
import { SortOrder } from "@/api/generated/coolERP.schemas";
import { WarehousesHeader } from "./WarehousesHeader";
import { WarehousesTable } from "./components/WarehousesTable";
import { WarehousesCards } from "./components/WarehousesCards";
import { EditWarehouseModal } from "./EditWarehouseModal";
import {
  COLUMNS,
  SORT_FIELD_BY_COLUMN,
  type ColumnId,
  type TableColumnId,
} from "./warehouses.constants";
import {
  type WarehousesQueryFilters,
  WAREHOUSES_TABLE_DEFAULT_STATE,
  toStoredWarehouses,
  fromStoredWarehouses,
} from "./warehouses.utils";

export function WarehousesPage() {
  const deleteMutation =
    useDeleteWarehouseInventoryWarehousesWarehouseIdDelete();
  const acquireLockMutation =
    useAcquireWarehouseLockInventoryWarehousesWarehouseIdLockPost();
  const releaseLockMutation =
    useReleaseWarehouseLockInventoryWarehousesWarehouseIdLockDelete();

  const list = useDocumentListPage<
    InvWarehouseResponseSchema,
    WarehousesQueryFilters,
    ColumnId,
    TableColumnId
  >({
    tableKey: "warehouses",
    defaultState: WAREHOUSES_TABLE_DEFAULT_STATE,
    toStored: toStoredWarehouses,
    fromStored: fromStoredWarehouses,
    columns: COLUMNS,
    widthsKey: "warehouses-table-widths",

    useList: (params, options) =>
      useListWarehousesInventoryWarehousesGet(params, {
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
      filter_author_id: headerFilters.authorId,
      filter_section_id: headerFilters.sectionId,
      filter_updated_from: headerFilters.dateRange?.from
        ? startOfDay(headerFilters.dateRange.from).toISOString()
        : undefined,
      filter_updated_to: headerFilters.dateRange?.to
        ? endOfDay(headerFilters.dateRange.to).toISOString()
        : undefined,
    }),
    getPosition: (id, params) =>
      getWarehousePositionInventoryWarehousesWarehouseIdPositionGet(
        id,
        params,
      ),

    entityName: "Склад",
    apiBaseUrl: "/api/v1/inventory/warehouses",
    acquireLockFn: (args) =>
      acquireLockMutation.mutateAsync({ warehouseId: args.id }),
    releaseLockFn: (args) =>
      releaseLockMutation.mutateAsync({ warehouseId: args.id }),
    deleteFn: (args) =>
      deleteMutation.mutateAsync({ warehouseId: args.id }),
    deletePending: deleteMutation.isPending,

    invalidateKey: ["inventory-warehouses"],
    savedTexts: { title: "Сохранено", entityLabel: "Склад" },
    deleteTexts: {
      deleted: "Склад удалён",
      locked423:
        "Склад заблокирован другим пользователем и не может быть удалён",
      genericError: "Не удалось удалить склад",
    },
    emptyTexts: {
      noData: "Складов пока нет",
      noMatch: "По вашему запросу ничего не найдено",
      noDataHint: "Как только появятся склады, они отобразятся здесь",
      noMatchHint: "Попробуйте изменить параметры поиска или фильтры",
      resetLabel: "Сбросить фильтры",
    },
  });

  // Открытие документа из URL (?id=...) — ссылка «Открыть» на /replication
  useOpenDocumentFromQuery<InvWarehouseResponseSchema>({
    fetchById: async (id) => {
      const res = await getWarehouseInventoryWarehousesWarehouseIdGet(id);
      return res.data ?? null;
    },
    openEdit: list.openEdit,
  });

  const renderHeader = useCallback(
    () => (
      <WarehousesHeader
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
        authorIdFilter={list.headerFilters.authorId}
        onAuthorIdFilterChange={(v) => list.setFilter("authorId", v)}
        sectionIdFilter={list.headerFilters.sectionId}
        onSectionIdFilterChange={(v) => list.setFilter("sectionId", v)}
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
        <WarehousesTable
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
        <WarehousesCards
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
        <EditWarehouseModal
          open={list.isModalOpen}
          onOpenChange={list.handleModalClose}
          initialData={list.editingItem}
          onSaved={list.handleSaved}
          readOnly={list.readOnly}
          readOnlyReason={list.readOnlyReason}
        />
      )}
      renderCopyModal={() => (
        <EditWarehouseModal
          key={`copy-${list.copyingItem?.id}`}
          open={list.isCopyOpen}
          onOpenChange={list.handleCopyModalClose}
          initialData={null}
          copyFromWarehouse={list.copyingItem}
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
      deleteDialogTitle="Удалить склад?"
      deleteDialogDescription="Склад будет помечен как удалённый (мягкое удаление). Останется в БД для аудита, но перестанет отображаться в списках."
      isCopyOpen={list.isCopyOpen}
    />
  );
}