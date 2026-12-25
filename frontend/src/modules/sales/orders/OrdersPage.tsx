// frontend/src/modules/sales/orders/OrdersPage.tsx
import { useCallback } from "react";
import { startOfDay, endOfDay, format } from "date-fns";
import { keepPreviousData } from "@tanstack/react-query";
import { useDocumentListPage } from "@/lib/document-form/useDocumentListPage";
import { DocumentListPage } from "@/lib/reusable/DocumentTable/DocumentListPage";
import {
  useGetSalesOrdersSalesOrdersGet,
  useDeleteSalesOrderSalesOrdersOrderIdDelete,
  useAcquireSalesOrderLockSalesOrdersOrderIdLockPost,
  useReleaseSalesOrderLockSalesOrdersOrderIdLockDelete,
  getSalesOrderPositionSalesOrdersOrderIdPositionGet,
} from "@/api/generated/sales-orders/sales-orders";
import type { SalesOrderResponseSchema } from "@/api/generated/coolERP.schemas";
import { SortOrder } from "@/api/generated/coolERP.schemas";
import { OrdersHeader } from "./OrdersHeader";
import { OrdersTable } from "./components/OrdersTable";
import { OrdersCards } from "./components/OrdersCards";
import { EditSalesOrderModal } from "./EditSalesOrderModal";
import {
  COLUMNS,
  SORT_FIELD_BY_COLUMN,
  type ColumnId,
  type TableColumnId,
} from "./orders.constants";
import {
  type OrdersQueryFilters,
  ORDERS_TABLE_DEFAULT_STATE,
  toStoredOrders,
  fromStoredOrders,
} from "./orders.utils";

export function OrdersPage() {
  const deleteMutation = useDeleteSalesOrderSalesOrdersOrderIdDelete();
  const acquireLockMutation =
    useAcquireSalesOrderLockSalesOrdersOrderIdLockPost();
  const releaseLockMutation =
    useReleaseSalesOrderLockSalesOrdersOrderIdLockDelete();

  const list = useDocumentListPage<
    SalesOrderResponseSchema,
    OrdersQueryFilters,
    ColumnId,
    TableColumnId
  >({
    tableKey: "sales-orders",
    defaultState: ORDERS_TABLE_DEFAULT_STATE,
    toStored: toStoredOrders,
    fromStored: fromStoredOrders,
    columns: COLUMNS,
    widthsKey: "orders-table-widths",

    useList: (params, options) =>
      useGetSalesOrdersSalesOrdersGet(params, {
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

      filter_customer_id: headerFilters.customerId,
      filter_supplier_id: headerFilters.supplierId,
      filter_manager_id: headerFilters.managerId,
      filter_doc_date_from: headerFilters.dateRange?.from
        ? format(headerFilters.dateRange.from, "yyyy-MM-dd")
        : undefined,
      filter_doc_date_to: headerFilters.dateRange?.to
        ? format(headerFilters.dateRange.to, "yyyy-MM-dd")
        : undefined,
      filter_doc_status: headerFilters.docStatus,
      filter_delivery_due_date_from: headerFilters.deliveryDateRange?.from
        ? startOfDay(headerFilters.deliveryDateRange.from).toISOString()
        : undefined,
      filter_delivery_due_date_to: headerFilters.deliveryDateRange?.to
        ? endOfDay(headerFilters.deliveryDateRange.to).toISOString()
        : undefined,
    }),
    getPosition: (id, params) =>
      getSalesOrderPositionSalesOrdersOrderIdPositionGet(id, params),

    entityName: "Заказ",
    apiBaseUrl: "/api/v1/sales/orders",
    acquireLockFn: (args) =>
      acquireLockMutation.mutateAsync({ orderId: args.id }),
    releaseLockFn: (args) =>
      releaseLockMutation.mutateAsync({ orderId: args.id }),
    deleteFn: (args) =>
      deleteMutation.mutateAsync({ orderId: args.id }),
    deletePending: deleteMutation.isPending,

    invalidateKey: ["sales-orders"],
    savedTexts: { title: "Сохранено", entityLabel: "Заказ" },
    deleteTexts: {
      deleted: "Заказ удалён",
      locked423:
        "Заказ заблокирован другим пользователем и не может быть удалён",
      genericError: "Не удалось удалить заказ",
    },
    emptyTexts: {
      noData: "Заказов пока нет",
      noMatch: "По вашему запросу ничего не найдено",
      noDataHint: "Как только появятся заказы, они отобразятся здесь",
      noMatchHint: "Попробуйте изменить параметры поиска или фильтры",
      resetLabel: "Сбросить фильтры",
    },
  });

  const renderHeader = useCallback(
    () => (
      <OrdersHeader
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
        statusFilter={list.headerFilters.docStatus}
        onStatusFilterChange={(v) => list.setFilter("docStatus", v)}
        deliveryDateRange={list.headerFilters.deliveryDateRange}
        onDeliveryDateRangeChange={(r) =>
          list.setFilter("deliveryDateRange", r)
        }
        customerIdFilter={list.headerFilters.customerId}
        onCustomerIdFilterChange={(v) => list.setFilter("customerId", v)}
        supplierIdFilter={list.headerFilters.supplierId}
        onSupplierIdFilterChange={(v) => list.setFilter("supplierId", v)}
        managerIdFilter={list.headerFilters.managerId}
        onManagerIdFilterChange={(v) => list.setFilter("managerId", v)}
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
        <OrdersTable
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
        <OrdersCards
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
        <EditSalesOrderModal
          open={list.isModalOpen}
          onOpenChange={list.handleModalClose}
          initialData={list.editingItem}
          onSaved={list.handleSaved}
          readOnly={list.readOnly}
          readOnlyReason={list.readOnlyReason}
          isMobile={list.isMobile}
        />
      )}
      renderCopyModal={() => (
        <EditSalesOrderModal
          key={`copy-${list.copyingItem?.id}`}
          open={list.isCopyOpen}
          onOpenChange={list.handleCopyModalClose}
          initialData={null}
          copyFromOrder={list.copyingItem}
          onSaved={list.handleSaved}
          readOnly={false}
          isMobile={list.isMobile}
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
      deleteDialogTitle="Удалить заказ?"
      deleteDialogDescription="Заказ будет помечен как удалённый (мягкое удаление). Останется в БД для аудита, но перестанет отображаться в списках."
      isCopyOpen={list.isCopyOpen}
    />
  );
}