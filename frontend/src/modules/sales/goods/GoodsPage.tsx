// frontend/src/modules/sales/goods/GoodsPage.tsx
import { useCallback } from "react";
import { startOfDay, endOfDay } from "date-fns";
import { keepPreviousData } from "@tanstack/react-query";
import { useDocumentListPage } from "@/lib/document-form/useDocumentListPage";
import { DocumentListPage } from "@/lib/reusable/DocumentTable/DocumentListPage";
import {
  useListGoodsSalesGoodsGet,
  useDeleteGoodsSalesGoodsGoodsIdDelete,
  useAcquireGoodsLockSalesGoodsGoodsIdLockPost,
  useReleaseGoodsLockSalesGoodsGoodsIdLockDelete,
  getGoodsPositionSalesGoodsGoodsIdPositionGet,
} from "@/api/generated/sales-goods/sales-goods";
import type { SalesGoodsResponseSchema } from "@/api/generated/coolERP.schemas";
import { SortOrder } from "@/api/generated/coolERP.schemas";
import { GoodsHeader } from "./GoodsHeader";
import { GoodsTable } from "./components/GoodsTable";
import { GoodsCards } from "./components/GoodsCards";
import { EditGoodModal } from "./EditGoodModal";
import {
  COLUMNS,
  SORT_FIELD_BY_COLUMN,
  type ColumnId,
  type TableColumnId,
} from "./goods.constants";
import {
  type GoodsQueryFilters,
  GOODS_TABLE_DEFAULT_STATE,
  toStoredGoods,
  fromStoredGoods,
} from "./goods.utils";

export function GoodsPage() {
  const deleteMutation = useDeleteGoodsSalesGoodsGoodsIdDelete();
  const acquireLockMutation = useAcquireGoodsLockSalesGoodsGoodsIdLockPost();
  const releaseLockMutation = useReleaseGoodsLockSalesGoodsGoodsIdLockDelete();

  const list = useDocumentListPage<
    SalesGoodsResponseSchema,
    GoodsQueryFilters,
    ColumnId,
    TableColumnId
  >({
    tableKey: "sales-goods",
    defaultState: GOODS_TABLE_DEFAULT_STATE,
    toStored: toStoredGoods,
    fromStored: fromStoredGoods,
    columns: COLUMNS,
    widthsKey: "goods-table-widths",

    useList: (params, options) =>
      useListGoodsSalesGoodsGet(params, {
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
      filter_doc_status: headerFilters.status,
      filter_item_type_id: headerFilters.itemTypeId,
      filter_updated_from: headerFilters.dateRange?.from
        ? startOfDay(headerFilters.dateRange.from).toISOString()
        : undefined,
      filter_updated_to: headerFilters.dateRange?.to
        ? endOfDay(headerFilters.dateRange.to).toISOString()
        : undefined,
    }),
    getPosition: (id, params) =>
      getGoodsPositionSalesGoodsGoodsIdPositionGet(id, params),

    entityName: "Товар",
    apiBaseUrl: "/api/v1/sales/goods",
    acquireLockFn: (args) =>
      acquireLockMutation.mutateAsync({ goodsId: args.id }),
    releaseLockFn: (args) =>
      releaseLockMutation.mutateAsync({ goodsId: args.id }),
    deleteFn: (args) =>
      deleteMutation.mutateAsync({ goodsId: args.id }),
    deletePending: deleteMutation.isPending,

    invalidateKey: ["sales-goods"],
    savedTexts: { title: "Сохранено", entityLabel: "Товар" },
    deleteTexts: {
      deleted: "Товар удалён",
      locked423:
        "Товар заблокирован другим пользователем и не может быть удалён",
      genericError: "Не удалось удалить товар",
    },
    emptyTexts: {
      noData: "Товаров пока нет",
      noMatch: "По вашему запросу ничего не найдено",
      noDataHint: "Как только появятся товары, они отобразятся здесь",
      noMatchHint: "Попробуйте изменить параметры поиска или фильтры",
      resetLabel: "Сбросить фильтры",
    },
  });

  const renderHeader = useCallback(
    () => (
      <GoodsHeader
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
        itemTypeIdFilter={list.headerFilters.itemTypeId}
        onItemTypeIdFilterChange={(v) => list.setFilter("itemTypeId", v)}
        authorIdFilter={list.headerFilters.authorId}
        onAuthorIdFilterChange={(v) => list.setFilter("authorId", v)}
        sectionIdFilter={list.headerFilters.sectionId}
        onSectionIdFilterChange={(v) => list.setFilter("sectionId", v)}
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
        <GoodsTable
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
        <GoodsCards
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
        <EditGoodModal
          open={list.isModalOpen}
          onOpenChange={list.handleModalClose}
          initialData={list.editingItem}
          onSaved={list.handleSaved}
          readOnly={list.readOnly}
          readOnlyReason={list.readOnlyReason}
        />
      )}
      renderCopyModal={() => (
        <EditGoodModal
          key={`copy-${list.copyingItem?.id}`}
          open={list.isCopyOpen}
          onOpenChange={list.handleCopyModalClose}
          initialData={null}
          copyFromGood={list.copyingItem}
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
      deleteDialogTitle="Удалить товар?"
      deleteDialogDescription="Товар будет помечен как удалённый (мягкое удаление). Останется в БД для аудита, но перестанет отображаться в списках."
      isCopyOpen={list.isCopyOpen}
    />
  );
}