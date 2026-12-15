// frontend/src/modules/inventory/warehouses/WarehousesPage.tsx

import { useState, useEffect, useMemo, useCallback } from "react";
import { useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { useToast } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
import { startOfDay, endOfDay } from "date-fns";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useResizableColumns } from "@/components/hooks/useResizableColumns";
import { Pagination } from "@/lib/reusable/Pagination";
import { useReleaseLockOnUnload } from "@/lib/document-form/useReleaseLockOnUnload";
import { useDocumentModal } from "@/lib/document-form/useDocumentModal";
import { useTableFilters } from "@/lib/ui-preferences/useTableFilters";
import { DocumentListSkeleton } from "@/lib/reusable/DocumentListSkeleton";
import { EditWarehouseModal } from "./EditWarehouseModal";
import { WarehousesTable } from "./components/WarehousesTable";
import { WarehousesCards } from "./components/WarehousesCards";
import { WarehousesHeader } from "./WarehousesHeader";
import { COLUMNS } from "./warehouses.constants";
import { useMediaQuery } from "usehooks-ts";
import { ListFilter, X, Loader2, Trash2 } from "lucide-react";
import {
  useListWarehousesInventoryWarehousesGet,
  useDeleteWarehouseInventoryWarehousesWarehouseIdDelete,
  useAcquireWarehouseLockInventoryWarehousesWarehouseIdLockPost,
  useReleaseWarehouseLockInventoryWarehousesWarehouseIdLockDelete,
} from "@/api/generated/inventory-warehouses/inventory-warehouses";
import type { InvWarehouseResponseSchema } from "@/api/generated/coolERP.schemas";
import { SortOrder } from "@/api/generated/coolERP.schemas";
import { type ColumnState, type ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import { useTablePreferences } from "@/lib/ui-preferences/useTablePreferences";
import {
  type WarehousesTableViewState,
  type WarehousesQueryFilters,
  WAREHOUSES_TABLE_DEFAULT_STATE,
  toStoredWarehouses,
  fromStoredWarehouses,
  locateRecord,
} from "./warehouses.utils";

export function WarehousesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const isMobile = useMediaQuery("(max-width: 1023px)");

  const {
    state: viewState,
    setState: setViewState,
    isRestored,
  } = useTablePreferences<WarehousesTableViewState>({
    tableKey: "warehouses",
    defaultState: WAREHOUSES_TABLE_DEFAULT_STATE,
    toStored: toStoredWarehouses,
    fromStored: fromStoredWarehouses,
  });

  const columnStates: ColumnStates = viewState.columnStates;
  const search: string = viewState.search;
  const page: number = viewState.page;
  const pageSize = viewState.pageSize;

  const [jumpInput, setJumpInput] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [deleteWarehouseId, setDeleteWarehouseId] = useState<string | null>(null);
  const [highlightedId, setHighlightedWarehouseId] = useState<string | null>(null);
  const [copyingWarehouse, setCopyingWarehouse] = useState<InvWarehouseResponseSchema | null>(null);
  const [isCopyOpen, setIsCopyOpen] = useState(false);

  const { widths, handleMouseDown, resetWidths } = useResizableColumns(
    COLUMNS,
    "warehouses-table-widths",
  );

  const setPage = useCallback(
    (next: number) => setViewState((prev) => ({ ...prev, page: next })),
    [setViewState],
  );

  // ✅ Универсальный хук для фильтров и поиска
  const {
    searchInput,
    setSearchInput,
    headerFilters,
    setFilter,
    resetAllFilters,
    totalActiveFilters,
  } = useTableFilters({
    columnStates,
    defaultColumnStates: WAREHOUSES_TABLE_DEFAULT_STATE.columnStates,
    search,
    onSearchChange: (s) => setViewState((prev) => ({ ...prev, search: s })),
    onColumnStatesChange: (states) => setViewState((prev) => ({ ...prev, columnStates: states })),
    onPageReset: () => setPage(1),
    // ✅ Сбрасываем ВСЁ состояние (включая pageSize) при клике на «Сбросить фильтры»
    onResetAll: () => setViewState(WAREHOUSES_TABLE_DEFAULT_STATE),
    storageKey: "warehouses",
  });

  const setColumnStates = useCallback(
    (action: any) => {
      setViewState((prev) => ({
        ...prev,
        columnStates: typeof action === "function" ? action(prev.columnStates) : action,
      }));
    },
    [setViewState],
  );

  const sortColumnId = useMemo(
    () => Object.keys(columnStates).find((id) => columnStates[id].sort !== null) ?? null,
    [columnStates],
  );
  const sortDirection = sortColumnId ? columnStates[sortColumnId].sort : null;

  const handleColumnChange = useCallback(
    (columnId: string, patch: Partial<ColumnState>) => {
      setColumnStates((prev: ColumnStates) => {
        const next: ColumnStates = {
          ...prev,
          [columnId]: { ...prev[columnId], ...patch },
        };
        if (patch.sort !== undefined && patch.sort !== null) {
          for (const key of Object.keys(next)) {
            if (key !== columnId) {
              next[key] = { ...next[key], sort: null };
            }
          }
        }
        return next;
      });
      setPage(1);
    },
    [setColumnStates, setPage],
  );

  // ✅ Фильтры только из шапки (колоночных фильтров нет — только сортировка)
  const queryFilters: WarehousesQueryFilters = useMemo(
    () => ({
      search: search || undefined,
      sort_by: (sortColumnId as WarehousesQueryFilters["sort_by"]) || undefined,
      sort_order: sortDirection === "desc"
        ? SortOrder.desc
        : sortDirection === "asc"
          ? SortOrder.asc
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
    [search, sortColumnId, sortDirection, headerFilters],
  );

  const { data, isLoading, isFetching, refetch } = useListWarehousesInventoryWarehousesGet(
    {
      skip: (page - 1) * pageSize,
      limit: pageSize,
      ...queryFilters,
    },
    {
      query: {
        enabled: isRestored,
        placeholderData: keepPreviousData,
      },
    },
  );

  const deleteMutation = useDeleteWarehouseInventoryWarehousesWarehouseIdDelete();
  const acquireLockMutation = useAcquireWarehouseLockInventoryWarehousesWarehouseIdLockPost();
  const releaseLockMutation = useReleaseWarehouseLockInventoryWarehousesWarehouseIdLockDelete();

  // ✅ Универсальный хук для модалки и блокировок
  const {
    isModalOpen,
    editingItem: editingWarehouse,
    readOnly,
    readOnlyReason,
    openEdit,
    openCreate,
    handleModalClose,
  } = useDocumentModal<InvWarehouseResponseSchema>({
    entityName: "Склад",
    acquireLockFn: (args) =>
      acquireLockMutation.mutateAsync({ warehouseId: args.id }),
    releaseLockFn: (args) =>
      releaseLockMutation.mutateAsync({ warehouseId: args.id }),
  });

  // ✅ Снятие блокировки при закрытии вкладки
  useReleaseLockOnUnload({
    isOpen: isModalOpen,
    docId: editingWarehouse?.id,
    readOnly: readOnly,
    apiBaseUrl: "/api/v1/inventory/warehouses",
  });

  const warehouses = data?.data?.items ?? [];
  const total = data?.data?.total ?? 0;
  const totalPages: number = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    if (!isRestored || data === undefined) return;
    if (page > totalPages) setPage(totalPages);
  }, [isRestored, data, page, totalPages, setPage]);

  useEffect(() => {
    if (highlightedId) {
      const timer = setTimeout(() => setHighlightedWarehouseId(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [highlightedId]);

  const handleWarehouseSaved = useCallback(
    async (newId: string, newName?: string) => {
      await queryClient.invalidateQueries({ queryKey: ["inventory-warehouses"] });
      const refreshed = await refetch();
      const currentItems = refreshed.data?.data?.items ?? [];

      if (currentItems.some((item) => item.id === newId)) {
        setHighlightedWarehouseId(newId);
        toast({ title: "Сохранено", description: `Склад "${newName ?? ''}" обновлён` });
        return;
      }

      try {
        const location = await locateRecord(newId, queryFilters, pageSize);
        if (location === null) {
          toast({
            title: "Сохранено",
            description:
              totalActiveFilters > 0 || search
                ? "Запись не отображается в текущем списке: она не подходит под активные фильтры или условия поиска."
                : "Запись не найдена в списке. Обновите страницу.",
          });
          return;
        }

        const targetPage: number = location.page;
        toast({
          title: "Сохранено",
          description: `Запись «${newName ?? ""}» теперь на странице ${targetPage} (позиция ${location.position}).`,
          action: (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPage(targetPage);
                setHighlightedWarehouseId(newId);
              }}
            >
              Перейти
            </Button>
          ),
        });
      } catch (error: unknown) {
        const err = error as { response?: { data?: { detail?: string } } };
        toast({
          variant: "destructive",
          title: "Ошибка навигации",
          description: err?.response?.data?.detail || "Не удалось определить страницу записи",
        });
      }
    },
    [queryClient, refetch, queryFilters, pageSize, setPage, toast, totalActiveFilters, search],
  );

  const handleDelete = async (): Promise<void> => {
    if (!deleteWarehouseId) return;
    try {
      await deleteMutation.mutateAsync({ warehouseId: deleteWarehouseId });
      await refetch();
      setDeleteWarehouseId(null);
      toast({ title: "Склад удалён" });
    } catch (error: unknown) {
      const err = error as { response?: { status?: number; data?: { detail?: string } } };
      toast({
        variant: "destructive",
        title: "Ошибка удаления",
        description:
          err?.response?.status === 423
            ? "Склад заблокирован другим пользователем и не может быть удалён"
            : err?.response?.data?.detail || "Не удалось удалить склад",
      });
    }
  };

  const openCopy = (item: InvWarehouseResponseSchema) => {
    setCopyingWarehouse(item);
    setIsCopyOpen(true);
  };

  const handleCopyModalOpenChange = (open: boolean) => {
    setIsCopyOpen(open);
    if (!open) setCopyingWarehouse(null);
  };

  return (
    <div className="flex flex-col h-full gap-4 overflow-hidden">
      <div className="shrink-0">
        <WarehousesHeader
          searchInput={searchInput}
          onSearchInputChange={setSearchInput}
          total={total}
          isLoading={isFetching}
          onRefresh={refetch}
          onCreate={openCreate}
          activeFiltersCount={totalActiveFilters}
          onResetFilters={resetAllFilters}
          onResetWidths={resetWidths}
          authorIdFilter={headerFilters.authorId}
          onAuthorIdFilterChange={(v) => setFilter("authorId", v)}
          sectionIdFilter={headerFilters.sectionId}
          onSectionIdFilterChange={(v) => setFilter("sectionId", v)}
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
        ) : warehouses.length ? (
          <>
            <div className="hidden lg:block w-full h-full">
              <WarehousesTable
                items={warehouses}
                isLoading={isLoading}
                isFetching={isFetching}
                widths={widths}
                handleMouseDown={handleMouseDown}
                highlightedId={highlightedId}
                onEdit={openEdit}
                onCopy={openCopy}
                onDelete={setDeleteWarehouseId}
                sortColumnId={sortColumnId}
                columnStates={columnStates}
                handleColumnChange={handleColumnChange}
              />
            </div>
            <div className="block lg:hidden flex-1 min-h-0 overflow-y-auto">
              <WarehousesCards
                items={warehouses}
                isLoading={isLoading}
                isFetching={isFetching}
                highlightedId={highlightedId}
                onEdit={openEdit}
                onCopy={openCopy}
                onDelete={setDeleteWarehouseId}
                sortColumnId={sortColumnId}
              />
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center text-muted-foreground py-12 text-center px-4 h-full">
            <ListFilter className="h-12 w-12 mb-4 opacity-20" />
            <p className="text-lg font-medium">
              {totalActiveFilters > 0 || search ? "По вашему запросу ничего не найдено" : "Складов пока нет"}
            </p>
            <p className="text-sm mb-4">
              {totalActiveFilters > 0 || search ? "Попробуйте изменить параметры поиска или фильтры" : "Как только появятся склады, они отобразятся здесь"}
            </p>
            {(totalActiveFilters > 0 || search) && (
              <Button variant="outline" onClick={resetAllFilters}>
                <X className="h-4 w-4 mr-2" /> Сбросить фильтры
              </Button>
            )}
          </div>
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
          onPageSizeChange={(val) => {
            setViewState((prev) => ({ ...prev, pageSize: Number(val), page: 1 }));
          }}
          onJumpInputChange={setJumpInput}
        />
      </div>

      <EditWarehouseModal
        open={isModalOpen}
        onOpenChange={handleModalClose}
        initialData={editingWarehouse}
        onSaved={handleWarehouseSaved}
        readOnly={readOnly}
        readOnlyReason={readOnlyReason}
      />

      {isCopyOpen && copyingWarehouse && (
        <EditWarehouseModal
          key={`copy-${copyingWarehouse.id}`}
          open={isCopyOpen}
          onOpenChange={handleCopyModalOpenChange}
          initialData={null}
          copyFromWarehouse={copyingWarehouse}
          onSaved={handleWarehouseSaved}
        />
      )}

      <AlertDialog open={!!deleteWarehouseId} onOpenChange={(open) => !open && setDeleteWarehouseId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить склад?</AlertDialogTitle>
            <AlertDialogDescription>
              Это действие нельзя отменить. Связанные документы могут быть затронуты.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} disabled={deleteMutation.isPending} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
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