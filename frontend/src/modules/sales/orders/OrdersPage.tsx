// frontend/src/modules/sales/orders/OrdersPage.tsx
import { useState, useEffect, useMemo, useCallback } from "react";
import { useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { useToast } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
import { startOfDay, endOfDay, format } from "date-fns";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useResizableColumns } from "@/components/hooks/useResizableColumns";
import { Pagination } from "@/lib/reusable/Pagination";
import { useReleaseLockOnUnload } from "@/lib/document-form/useReleaseLockOnUnload";
import { useDocumentModal } from "@/lib/document-form/useDocumentModal";
import { useTableFilters } from "@/lib/ui-preferences/useTableFilters";
import { DocumentListSkeleton } from "@/lib/reusable/DocumentListSkeleton";
import { ListFilter, X, Loader2, Trash2 } from "lucide-react";
import { useMediaQuery } from "@/components/hooks/useMediaQuery"

import {
  useGetSalesOrdersSalesOrdersGet,
  useDeleteSalesOrderSalesOrdersOrderIdDelete,
  useAcquireSalesOrderLockSalesOrdersOrderIdLockPost,
  useReleaseSalesOrderLockSalesOrdersOrderIdLockDelete,
  getSalesOrderPositionSalesOrdersOrderIdPositionGet,
} from "@/api/generated/sales-orders/sales-orders";
import {
  SalesOrderResponseSchema,
  SortOrder,
} from "@/api/generated/coolERP.schemas";
import {
  type ColumnState,
  type ColumnStates,
} from "@/lib/reusable/ColumnHeaderMenu";
import { useTablePreferences } from "@/lib/ui-preferences/useTablePreferences";

import { EditSalesOrderModal } from "./EditSalesOrderModal";
import { OrdersHeader } from "./OrdersHeader";
import { OrdersTable } from "./components/OrdersTable";
import { OrdersCards } from "./components/OrdersCards";
import {
  COLUMNS,
  SORT_FIELD_BY_COLUMN,
  type ColumnId,
} from "./orders.constants";
import {
  type OrdersTableViewState,
  type OrdersQueryFilters,
  ORDERS_TABLE_DEFAULT_STATE,
  toStoredOrders,
  fromStoredOrders,
} from "./orders.utils";

// ✅ Тип query-параметров эндпоинта позиции (ревизия №18)
type OrderPositionParams = NonNullable<
  Parameters<typeof getSalesOrderPositionSalesOrdersOrderIdPositionGet>[1]
>;

export function OrdersPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const isMobile = useMediaQuery("(max-width: 1023px)");

  const {
    state: viewState,
    setState: setViewState,
    isRestored,
  } = useTablePreferences<OrdersTableViewState>({
    tableKey: "sales-orders", // ✅ бэкенд (preferences.tables["sales-orders"])
    defaultState: ORDERS_TABLE_DEFAULT_STATE,
    toStored: toStoredOrders,
    fromStored: fromStoredOrders,
  });

  const columnStates: ColumnStates<ColumnId> = viewState.columnStates;
  const search: string = viewState.search;
  const page: number = viewState.page;
  const pageSize = viewState.pageSize;

  const [jumpInput, setJumpInput] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [deleteOrderId, setDeleteOrderId] = useState<string | null>(null);
  const [highlightedOrderId, setHighlightedOrderId] = useState<string | null>(
    null,
  );
  const [copyingOrder, setCopyingOrder] =
    useState<SalesOrderResponseSchema | null>(null);
  const [isCopyOpen, setIsCopyOpen] = useState(false);

  // ✅ COLUMNS as const → TId = TableColumnId (включая "actions")
  //    widths: Record<TableColumnId, number>, handleMouseDown: (columnId: TableColumnId, e) => void
  //    Совместимо с DocumentTable (Record<TId | "actions", number> = Record<TableColumnId, number>).
  //    Касты не нужны — проверено по типам хука (generic TId из COLUMNS).
  const { widths, handleMouseDown, resetWidths } = useResizableColumns(
    COLUMNS,
    "orders-table-widths",
  );

  const setPage = useCallback(
    (next: number) => setViewState((prev) => ({ ...prev, page: next })),
    [setViewState],
  );

  const {
    searchInput,
    setSearchInput,
    headerFilters,
    setFilter,
    resetAllFilters,
    totalActiveFilters,
  } = useTableFilters({
    columnStates,
    defaultColumnStates: ORDERS_TABLE_DEFAULT_STATE.columnStates,
    search,
    onSearchChange: (s) => setViewState((prev) => ({ ...prev, search: s })),
    onColumnStatesChange: (states) =>
      setViewState((prev) => ({ ...prev, columnStates: states })),
    onPageReset: () => setPage(1),
    onResetAll: () => setViewState(ORDERS_TABLE_DEFAULT_STATE),
    storageKey: "orders", // ✅ localStorage (filters-orders); отличается от tableKey — нормально
  });

  // ✅ Без any — типизированный сеттер (гайд п.3)
  const setColumnStates = useCallback(
    (
      action:
        | ColumnStates<ColumnId>
        | ((prev: ColumnStates<ColumnId>) => ColumnStates<ColumnId>),
    ) => {
      setViewState((prev) => ({
        ...prev,
        columnStates:
          typeof action === "function" ? action(prev.columnStates) : action,
      }));
    },
    [setViewState],
  );

  // ✅ Один каст на границе Object.keys (иначе string[]) — дальше ColumnId | null
  const sortColumnId = useMemo(
    () =>
      (Object.keys(columnStates) as ColumnId[]).find(
        (id) => columnStates[id].sort !== null,
      ) ?? null,
    [columnStates],
  );
  const sortDirection = sortColumnId ? columnStates[sortColumnId].sort : null;

  // ✅ handleColumnChange: (columnId: ColumnId, ...) — без кастов внутри
  const handleColumnChange = useCallback(
    (columnId: ColumnId, patch: Partial<ColumnState>) => {
      setColumnStates((prev: ColumnStates<ColumnId>) => {
        const next: ColumnStates<ColumnId> = {
          ...prev,
          [columnId]: { ...prev[columnId], ...patch },
        };
        if (patch.sort !== undefined && patch.sort !== null) {
          for (const key of Object.keys(next) as ColumnId[]) {
            if (key !== columnId) next[key] = { ...next[key], sort: null };
          }
        }
        return next;
      });
      setPage(1);
    },
    [setColumnStates, setPage],
  );

  const queryFilters: OrdersQueryFilters = useMemo(
    () => ({
      search: search || undefined,
      // ✅ Точечный каст, без as any (гайд п.10)
      sort_by: sortColumnId
        ? (SORT_FIELD_BY_COLUMN[
          sortColumnId
        ] as OrdersQueryFilters["sort_by"])
        : undefined,
      sort_order: sortColumnId
        ? sortDirection === "desc"
          ? SortOrder.desc
          : SortOrder.asc
        : undefined,

      // ✅ Существующие фильтры
      filter_customer_id: headerFilters.customerId,
      filter_supplier_id: headerFilters.supplierId,
      filter_manager_id: headerFilters.managerId,
      // ✅ doc_date — тип date, бэкенд принимает yyyy-MM-dd
      filter_doc_date_from: headerFilters.dateRange?.from
        ? format(headerFilters.dateRange.from, "yyyy-MM-dd")
        : undefined,
      filter_doc_date_to: headerFilters.dateRange?.to
        ? format(headerFilters.dateRange.to, "yyyy-MM-dd")
        : undefined,

      // ✅ НОВЫЕ ФИЛЬТРЫ
      filter_doc_status: headerFilters.docStatus,
      // ✅ delivery_due_date — тип datetime, бэкенд принимает UTC (см. crud.py)
      filter_delivery_due_date_from: headerFilters.deliveryDateRange?.from
        ? startOfDay(headerFilters.deliveryDateRange.from).toISOString()
        : undefined,
      filter_delivery_due_date_to: headerFilters.deliveryDateRange?.to
        ? endOfDay(headerFilters.deliveryDateRange.to).toISOString()
        : undefined,
    }),
    [search, sortColumnId, sortDirection, headerFilters],
  );

  const { data, isLoading, isFetching, refetch } =
    useGetSalesOrdersSalesOrdersGet(
      { skip: (page - 1) * pageSize, limit: pageSize, ...queryFilters },
      { query: { enabled: isRestored, placeholderData: keepPreviousData } },
    );

  const deleteMutation = useDeleteSalesOrderSalesOrdersOrderIdDelete();
  const acquireLockMutation =
    useAcquireSalesOrderLockSalesOrdersOrderIdLockPost();
  const releaseLockMutation =
    useReleaseSalesOrderLockSalesOrdersOrderIdLockDelete();

  const {
    isModalOpen,
    editingItem: editingOrder,
    readOnly,
    readOnlyReason,
    openEdit,
    openCreate,
    handleModalClose,
  } = useDocumentModal<SalesOrderResponseSchema>({
    entityName: "Заказ",
    acquireLockFn: (args) =>
      acquireLockMutation.mutateAsync({ orderId: args.id }),
    releaseLockFn: (args) =>
      releaseLockMutation.mutateAsync({ orderId: args.id }),
  });

  useReleaseLockOnUnload({
    isOpen: isModalOpen,
    docId: editingOrder?.id,
    readOnly: readOnly,
    apiBaseUrl: "/api/v1/sales/orders",
  });

  const items = data?.data?.items ?? [];
  const total = data?.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  // ✅ Сброс страницы, если page > totalPages (гайд п.15)
  useEffect(() => {
    if (!isRestored || data === undefined) return;
    if (page > totalPages) setPage(totalPages);
  }, [isRestored, data, page, totalPages, setPage]);

  // ✅ Сброс подсветки через 3 секунды (гайд п.15)
  useEffect(() => {
    if (highlightedOrderId) {
      const timer = setTimeout(() => setHighlightedOrderId(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [highlightedOrderId]);

  // ✅ handleSaved(id, name?) — единое имя, полные тексты (гайд п.14)
  const handleSaved = useCallback(
    async (id: string, name?: string) => {
      await queryClient.invalidateQueries({ queryKey: ["sales-orders"] });
      const refreshed = await refetch();
      const currentItems = refreshed.data?.data?.items ?? [];

      if (currentItems.some((item) => item.id === id)) {
        setHighlightedOrderId(id);
        toast({
          title: "Сохранено",
          description: name ? `Заказ «${name}» сохранён` : undefined,
        });
        return;
      }

      try {
        // ✅ Позиционные аргументы: orderId, затем query-параметры.
        // Явная аннотация проверяет на этапе компиляции, что набор параметров
        // позиции совпадает с набором параметров списка (инвариант №18).
        const positionParams: OrderPositionParams = queryFilters;
        const res = await getSalesOrderPositionSalesOrdersOrderIdPositionGet(
          id,
          positionParams,
        );

        const position: number | null = res.data?.position ?? null;
        const totalFromPos: number = res.data?.total ?? 0;

        if (position === null) {
          toast({
            title: "Сохранено",
            description:
              totalActiveFilters > 0 || search
                ? "Запись не отображается в текущем списке: она не подходит под активные фильтры или условия поиска"
                : "Запись не найдена в списке. Обновите страницу",
          });
          return;
        }

        const targetPage: number = Math.floor(position / pageSize) + 1;
        const totalPagesFromPos: number = Math.max(
          1,
          Math.ceil(totalFromPos / pageSize),
        );
        toast({
          title: "Сохранено",
          description: `Заказ «${name ?? "—"}» на странице ${targetPage} из ${totalPagesFromPos} (позиция ${position + 1})`,
          action: (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPage(targetPage);
                setHighlightedOrderId(id);
              }}
            >
              Перейти
            </Button>
          ),
        });
      } catch (error: unknown) {
        const err = error as {
          response?: { status?: number; data?: { detail?: string } };
        };
        toast({
          variant: "destructive",
          title: "Ошибка навигации",
          description:
            err?.response?.status === 404
              ? "Запись не найдена или недоступна."
              : err?.response?.data?.detail ||
              "Не удалось определить страницу записи",
        });
      }
    },
    [
      queryClient,
      refetch,
      queryFilters,
      pageSize,
      setPage,
      toast,
      totalActiveFilters,
      search,
    ],
  );

  // ✅ handleDelete — useCallback + finally (гайд п.18, п.30.1, п.30.4)
  const handleDelete = useCallback(async () => {
    if (!deleteOrderId) return;
    try {
      await deleteMutation.mutateAsync({ orderId: deleteOrderId });
      await refetch();
      toast({ title: "Заказ удалён" });
    } catch (error: unknown) {
      const err = error as {
        response?: { status?: number; data?: { detail?: string } };
      };
      toast({
        variant: "destructive",
        title: "Ошибка удаления",
        description:
          err?.response?.status === 423
            ? "Заказ заблокирован другим пользователем и не может быть удалён"
            : err?.response?.data?.detail || "Не удалось удалить заказ",
      });
    } finally {
      // ✅ Диалог закрывается и при ошибке (гайд п.30.4)
      setDeleteOrderId(null);
    }
  }, [deleteOrderId, deleteMutation, refetch, toast]);

  // ✅ openCopy(item) — единое имя (гайд п.17)
  const openCopy = useCallback((item: SalesOrderResponseSchema) => {
    setCopyingOrder(item);
    setIsCopyOpen(true);
  }, []);

  const handleCopyModalClose = useCallback((open: boolean) => {
    setIsCopyOpen(open);
    if (!open) setCopyingOrder(null);
  }, []);

  // ✅ Empty-state — вынесен в переменную, чтобы переиспользовать в OrdersTable.emptyState
  //    и в мобильной ветке (OrdersCards не имеет emptyState)
  const emptyState = (
    <div className="flex flex-col items-center justify-center text-muted-foreground py-12 text-center px-4">
      <ListFilter className="h-12 w-12 mb-4 opacity-20" />
      <p className="text-lg font-medium">
        {totalActiveFilters > 0 || search
          ? "По вашему запросу ничего не найдено"
          : "Заказов пока нет"}
      </p>
      <p className="text-sm mb-4">
        {totalActiveFilters > 0 || search
          ? "Попробуйте изменить параметры поиска или фильтры"
          : "Как только появятся заказы, они отобразятся здесь"}
      </p>
      {(totalActiveFilters > 0 || search) && (
        <Button variant="outline" onClick={resetAllFilters}>
          <X className="h-4 w-4 mr-2" /> Сбросить фильтры
        </Button>
      )}
    </div>
  );

  return (
    <div className="flex flex-col h-full gap-4 overflow-hidden">
      <div className="shrink-0">
        <OrdersHeader
          searchInput={searchInput}
          onSearchInputChange={setSearchInput}
          total={total}
          isLoading={isFetching}
          onRefresh={refetch}
          onCreate={openCreate}
          activeFiltersCount={totalActiveFilters}
          onResetFilters={resetAllFilters}
          onResetWidths={resetWidths}
          statusFilter={headerFilters.docStatus}
          onStatusFilterChange={(v) => setFilter("docStatus", v)}
          deliveryDateRange={headerFilters.deliveryDateRange}
          onDeliveryDateRangeChange={(r) => setFilter("deliveryDateRange", r)}
          customerIdFilter={headerFilters.customerId}
          onCustomerIdFilterChange={(v) => setFilter("customerId", v)}
          supplierIdFilter={headerFilters.supplierId}
          onSupplierIdFilterChange={(v) => setFilter("supplierId", v)}
          managerIdFilter={headerFilters.managerId}
          onManagerIdFilterChange={(v) => setFilter("managerId", v)}
          dateRange={headerFilters.dateRange}
          onDateRangeChange={(r) => setFilter("dateRange", r)}
          isMobile={isMobile}
          filtersOpen={filtersOpen}
          onToggleFilters={() => setFiltersOpen((v) => !v)}
        />
      </div>

      <div className="flex-1 min-h-0">
        {!isRestored || isLoading ? (
          <DocumentListSkeleton rows={5} />
        ) : (
          <>
            <div className="hidden lg:block w-full h-full">
              <OrdersTable
                items={items}
                isFetching={isFetching}
                widths={widths}
                handleMouseDown={handleMouseDown}
                columnStates={columnStates}
                handleColumnChange={handleColumnChange}
                highlightedId={highlightedOrderId}
                onEdit={openEdit}
                onCopy={openCopy}
                onDelete={setDeleteOrderId}
                sortColumnId={sortColumnId}
                emptyState={emptyState}
              />
            </div>
            {/* ✅ overflow-hidden: скроллится только OrdersCards (max-h + overflow-y-auto внутри),
                иначе двойной скролл-контейнер (гайд п.6, п.31) */}
            <div className="block lg:hidden flex-1 min-h-0 overflow-hidden">
              {items.length ? (
                <OrdersCards
                  items={items}
                  onEdit={openEdit}
                  onCopy={openCopy}
                  onDelete={setDeleteOrderId}
                  highlightedId={highlightedOrderId}
                  isFetching={isFetching}
                  sortColumnId={sortColumnId}
                />
              ) : (
                emptyState
              )}
            </div>
          </>
        )}
      </div>

      <div className="shrink-0">
        <Pagination
          page={page}
          pageSize={pageSize}
          total={total}
          isFetching={isFetching}
          jumpInput={jumpInput}
          onPageChange={setPage}
          onPageSizeChange={(val) =>
            setViewState((prev) => ({
              ...prev,
              pageSize: Number(val),
              page: 1,
            }))
          }
          onJumpInputChange={setJumpInput}
        />
      </div>

      <EditSalesOrderModal
        open={isModalOpen}
        onOpenChange={handleModalClose}
        initialData={editingOrder}
        onSaved={handleSaved}
        readOnly={readOnly}
        readOnlyReason={readOnlyReason}
        isMobile={isMobile}
      />

      {isCopyOpen && copyingOrder && (
        <EditSalesOrderModal
          key={`copy-${copyingOrder.id}`}
          open={isCopyOpen}
          onOpenChange={handleCopyModalClose}
          initialData={null}
          copyFromOrder={copyingOrder}
          onSaved={handleSaved}
          readOnly={false}
          isMobile={isMobile}
        />
      )}

      <AlertDialog
        open={!!deleteOrderId}
        onOpenChange={(open) => !open && setDeleteOrderId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить заказ?</AlertDialogTitle>
            {/* ✅ Полный текст (гайд п.18, п.30.3) */}
            <AlertDialogDescription>
              Заказ будет помечен как удалённый (мягкое удаление). Останется
              в БД для аудита, но перестанет отображаться в списках.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleteMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteMutation.isPending ? (
                <Loader2 className="animate-spin mr-2 h-4 w-4" />
              ) : (
                <Trash2 className="mr-2 h-4 w-4" />
              )}
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}