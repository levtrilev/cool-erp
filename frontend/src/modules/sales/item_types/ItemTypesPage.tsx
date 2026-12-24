// frontend/src/modules/sales/item_types/ItemTypesPage.tsx
import { useCallback } from "react";
import { startOfDay, endOfDay } from "date-fns";
import { keepPreviousData } from "@tanstack/react-query";
import { useDocumentListPage } from "@/lib/document-form/useDocumentListPage";
import { DocumentListPage } from "@/lib/reusable/DocumentTable/DocumentListPage";
import {
  useGetSalesItemTypesSalesItemTypesGet,
  useDeleteSalesItemTypeSalesItemTypesItemTypeIdDelete,
  useAcquireSalesItemTypeLockSalesItemTypesItemTypeIdLockPost,
  useReleaseSalesItemTypeLockSalesItemTypesItemTypeIdLockDelete,
  getItemTypePositionSalesItemTypesItemTypeIdPositionGet,
} from "@/api/generated/sales-item-types/sales-item-types";
import type { SalesItemTypeResponseSchema } from "@/api/generated/coolERP.schemas";
import { SortOrder } from "@/api/generated/coolERP.schemas";
import { ItemTypesHeader } from "./ItemTypesHeader";
import { ItemTypesTable } from "./components/ItemTypesTable";
import { ItemTypesCards } from "./components/ItemTypesCards";
import { EditItemTypeModal } from "./EditItemTypeModal";
import {
  COLUMNS,
  SORT_FIELD_BY_COLUMN,
  type ColumnId,
  type TableColumnId,
} from "./item-types.constants";
import {
  type ItemTypesQueryFilters,
  ITEM_TYPES_TABLE_DEFAULT_STATE,
  toStoredItemTypes,
  fromStoredItemTypes,
} from "./item-types.utils";

export function ItemTypesPage() {
  const deleteMutation =
    useDeleteSalesItemTypeSalesItemTypesItemTypeIdDelete();
  const acquireLockMutation =
    useAcquireSalesItemTypeLockSalesItemTypesItemTypeIdLockPost();
  const releaseLockMutation =
    useReleaseSalesItemTypeLockSalesItemTypesItemTypeIdLockDelete();

  const list = useDocumentListPage<
    SalesItemTypeResponseSchema,
    ItemTypesQueryFilters,
    ColumnId,
    TableColumnId
  >({
    tableKey: "sales-item-types",
    defaultState: ITEM_TYPES_TABLE_DEFAULT_STATE,
    toStored: toStoredItemTypes,
    fromStored: fromStoredItemTypes,
    columns: COLUMNS,
    widthsKey: "sales-item-types-table-widths",

    useList: (params, options) =>
      useGetSalesItemTypesSalesItemTypesGet(params, {
        query: {
          enabled: options.query.enabled,
          placeholderData: keepPreviousData,
        },
      }),
    buildQueryFilters: ({ search, sortBy, sortOrder, headerFilters }) => ({
      search: search || undefined,
      sort_by: sortBy
        ? (SORT_FIELD_BY_COLUMN[sortBy] as ItemTypesQueryFilters["sort_by"])
        : undefined,
      sort_order: sortOrder
        ? sortOrder === "desc"
          ? SortOrder.desc
          : SortOrder.asc
        : undefined,
      filter_item_class: headerFilters.itemClass,
      filter_section_id: headerFilters.sectionId,
      filter_author_id: headerFilters.authorId,
      filter_doc_status: headerFilters.status,
      filter_updated_from: headerFilters.dateRange?.from
        ? startOfDay(headerFilters.dateRange.from).toISOString()
        : undefined,
      filter_updated_to: headerFilters.dateRange?.to
        ? endOfDay(headerFilters.dateRange.to).toISOString()
        : undefined,
    }),
    getPosition: (id, params) =>
      getItemTypePositionSalesItemTypesItemTypeIdPositionGet(id, params),

    entityName: "Тип номенклатуры",
    apiBaseUrl: "/api/v1/sales/item-types",
    acquireLockFn: (args) =>
      acquireLockMutation.mutateAsync({ itemTypeId: args.id }),
    releaseLockFn: (args) =>
      releaseLockMutation.mutateAsync({ itemTypeId: args.id }),
    deleteFn: (args) =>
      deleteMutation.mutateAsync({ itemTypeId: args.id }),
    deletePending: deleteMutation.isPending,

    invalidateKey: ["sales-item-types"],
    savedTexts: { title: "Сохранено", entityLabel: "Тип номенклатуры" },
    deleteTexts: {
      deleted: "Тип номенклатуры удалён",
      locked423:
        "Тип номенклатуры заблокирован другим пользователем и не может быть удалён",
      genericError: "Не удалось удалить",
    },
    emptyTexts: {
      noData: "Типов номенклатуры пока нет",
      noMatch: "По вашему запросу ничего не найдено",
      noDataHint: "Как только появятся типы номенклатуры, они отобразятся здесь",
      noMatchHint: "Попробуйте изменить параметры поиска или фильтры",
      resetLabel: "Сбросить фильтры",
    },
  });

  const renderHeader = useCallback(
    () => (
      <ItemTypesHeader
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
        itemClassFilter={list.headerFilters.itemClass}
        onItemClassFilterChange={(v) => list.setFilter("itemClass", v)}
        sectionIdFilter={list.headerFilters.sectionId}
        onSectionIdFilterChange={(v) => list.setFilter("sectionId", v)}
        authorIdFilter={list.headerFilters.authorId}
        onAuthorIdFilterChange={(v) => list.setFilter("authorId", v)}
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
        <ItemTypesTable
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
        <ItemTypesCards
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
        <EditItemTypeModal
          open={list.isModalOpen}
          onOpenChange={list.handleModalClose}
          initialData={list.editingItem}
          onSaved={list.handleSaved}
          readOnly={list.readOnly}
          readOnlyReason={list.readOnlyReason}
        />
      )}
      renderCopyModal={() => (
        <EditItemTypeModal
          key={`copy-${list.copyingItem?.id}`}
          open={list.isCopyOpen}
          onOpenChange={list.handleCopyModalClose}
          initialData={null}
          copyFromItemType={list.copyingItem}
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
      deleteDialogTitle="Удалить тип номенклатуры?"
      deleteDialogDescription="Запись будет помечена как удалённая (мягкое удаление). Останется в БД для аудита, но перестанет отображаться в списках."
      isCopyOpen={list.isCopyOpen}
    />
  );
}