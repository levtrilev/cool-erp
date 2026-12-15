// frontend/src/modules/sales/regions/RegionsPage.tsx
import { useState, useEffect, useMemo, useCallback } from "react";
import { useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { useToast } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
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
import { ListFilter, X, Loader2, Trash2 } from "lucide-react";
import { useMediaQuery } from "usehooks-ts";


import {
  useListRegionsSalesRegionsGet,
  useDeleteRegionSalesRegionsRegionIdDelete,
  useAcquireRegionLockSalesRegionsRegionIdLockPost,
  useReleaseRegionLockSalesRegionsRegionIdLockDelete,
} from "@/api/generated/sales-regions/sales-regions";
import { SalesRegionResponseSchema, SortOrder } from "@/api/generated/coolERP.schemas";
import { type ColumnState, type ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import { useTablePreferences } from "@/lib/ui-preferences/useTablePreferences";

import { EditRegionModal } from "./EditRegionModal";
import { RegionsTable } from "./components/RegionsTable";
import { RegionsCards } from "./components/RegionsCards";
import { RegionsHeader } from "./RegionsHeader";
import { COLUMNS } from "./regions.constants";
import {
  type RegionsTableViewState,
  type RegionsQueryFilters,
  REGIONS_TABLE_DEFAULT_STATE,
  toStoredRegions,
  fromStoredRegions,
  locateRecord,
} from "./regions.utils";

export function RegionsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const isMobile = useMediaQuery("(max-width: 1023px)");

  const {
    state: viewState,
    setState: setViewState,
    isRestored,
  } = useTablePreferences<RegionsTableViewState>({
    tableKey: "regions",
    defaultState: REGIONS_TABLE_DEFAULT_STATE,
    toStored: toStoredRegions,
    fromStored: fromStoredRegions,
  });

  const columnStates: ColumnStates = viewState.columnStates;
  const search: string = viewState.search;
  const page: number = viewState.page;
  const pageSize = viewState.pageSize;

  const [jumpInput, setJumpInput] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [deleteRegionId, setDeleteRegionId] = useState<string | null>(null);
  const [highlightedRegionId, setHighlightedRegionId] = useState<string | null>(null);
  const [copyFromData, setCopyFromData] = useState<SalesRegionResponseSchema | null>(null);
  const [isCopyOpen, setIsCopyOpen] = useState(false);

  const { widths, handleMouseDown, resetWidths } = useResizableColumns(COLUMNS, "regions-table-widths");

  const setPage = useCallback(
    (next: number) => setViewState((prev) => ({ ...prev, page: next })),
    [setViewState],
  );

  // ✅ Универсальный хук для фильтров и поиска
  // Пока в регионах нет фильтров шапки — берём только поиск, сброс и счётчик.
  // Когда появятся фильтры, добавь сюда headerFilters и setFilter.
  const {
    searchInput,
    setSearchInput,
    resetAllFilters,
    totalActiveFilters,
  } = useTableFilters({
    columnStates,
    defaultColumnStates: REGIONS_TABLE_DEFAULT_STATE.columnStates,
    search,
    onSearchChange: (s) => setViewState((prev) => ({ ...prev, search: s })),
    onColumnStatesChange: (states) => setViewState((prev) => ({ ...prev, columnStates: states })),
    onPageReset: () => setPage(1),
    // ✅ Сбрасываем ВСЁ состояние (включая pageSize) при клике на «Сбросить фильтры»
    onResetAll: () => setViewState(REGIONS_TABLE_DEFAULT_STATE),
    storageKey: "regions",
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
  const queryFilters: RegionsQueryFilters = useMemo(
    () => ({
      search: search || undefined,
      sort_by: (sortColumnId as RegionsQueryFilters["sort_by"]) || undefined,
      sort_order:
        sortDirection === "desc"
          ? SortOrder.desc
          : sortDirection === "asc"
            ? SortOrder.asc
            : undefined,
    }),
    [search, sortColumnId, sortDirection],
  );

  const { data, isLoading, isFetching, refetch } = useListRegionsSalesRegionsGet(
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

  const deleteMutation = useDeleteRegionSalesRegionsRegionIdDelete();
  const acquireLockMutation = useAcquireRegionLockSalesRegionsRegionIdLockPost();
  const releaseLockMutation = useReleaseRegionLockSalesRegionsRegionIdLockDelete();

  // ✅ Универсальный хук для модалки и блокировок
  const {
    isModalOpen,
    editingItem: editingRegion,
    readOnly,
    readOnlyReason,
    openEdit,
    openCreate,
    handleModalClose,
  } = useDocumentModal<SalesRegionResponseSchema>({
    entityName: "Регион",
    acquireLockFn: (args) => acquireLockMutation.mutateAsync({ regionId: args.id }),
    releaseLockFn: (args) => releaseLockMutation.mutateAsync({ regionId: args.id }),
  });

  // ✅ Снятие блокировки при закрытии вкладки
  useReleaseLockOnUnload({
    isOpen: isModalOpen,
    docId: editingRegion?.id,
    readOnly: readOnly,
    apiBaseUrl: "/api/v1/sales/regions",
  });

  const regions = data?.data?.items ?? [];
  const total = data?.data?.total ?? 0;
  const totalPages: number = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    if (!isRestored || data === undefined) return;
    if (page > totalPages) setPage(totalPages);
  }, [isRestored, data, page, totalPages, setPage]);

  useEffect(() => {
    if (highlightedRegionId) {
      const timer = setTimeout(() => setHighlightedRegionId(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [highlightedRegionId]);

  const handleRegionSaved = useCallback(
    async (newId: string, newName: string) => {
      await queryClient.invalidateQueries({ queryKey: ["sales-regions"] });
      const refreshed = await refetch();
      const currentItems = refreshed.data?.data?.items ?? [];

      if (currentItems.some((item) => item.id === newId)) {
        setHighlightedRegionId(newId);
        toast({ title: "Сохранено", description: `Регион "${newName}" обновлён` });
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
          description: `Запись «${newName}» теперь на странице ${targetPage} (позиция ${location.position}).`,
          action: (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPage(targetPage);
                setHighlightedRegionId(newId);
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
    if (!deleteRegionId) return;
    try {
      await deleteMutation.mutateAsync({ regionId: deleteRegionId });
      await refetch();
      setDeleteRegionId(null);
      toast({ title: "Регион удалён" });
    } catch (error: unknown) {
      const err = error as { response?: { status?: number; data?: { detail?: string } } };
      toast({
        variant: "destructive",
        title: "Ошибка удаления",
        description: err?.response?.status === 423
          ? "Регион редактируется другим пользователем и не может быть удалён"
          : err?.response?.data?.detail || "Не удалось удалить регион",
      });
    }
  };

  const handleCopy = (item: SalesRegionResponseSchema) => {
    setCopyFromData(item);
    setIsCopyOpen(true);
  };

  const handleCopyModalClose = (open: boolean) => {
    setIsCopyOpen(open);
    if (!open) setCopyFromData(null);
  };

  return (
    <div className="flex flex-col h-full gap-4 overflow-hidden">
      <div className="shrink-0">
        <RegionsHeader
          searchInput={searchInput}
          onSearchInputChange={setSearchInput}
          total={total}
          isLoading={isFetching}
          onRefresh={refetch}
          onCreate={openCreate}
          activeFiltersCount={totalActiveFilters}
          onResetFilters={resetAllFilters}
          onResetWidths={resetWidths}
          isMobile={isMobile}
          filtersOpen={filtersOpen}
          onToggleFilters={() => setFiltersOpen((v) => !v)}
        />
      </div>

      <div className="flex-1 min-h-0">
        {!isRestored || isLoading ? (
          <DocumentListSkeleton rows={5} />
        ) : regions.length ? (
          <>
            <div className="hidden lg:block w-full h-full">
              <RegionsTable
                items={regions}
                isFetching={isFetching}
                isLoading={isLoading}
                widths={widths}
                handleMouseDown={handleMouseDown}
                columnStates={columnStates}
                handleColumnChange={handleColumnChange}
                highlightedId={highlightedRegionId}
                onEdit={openEdit}
                onCopy={handleCopy}
                onDelete={setDeleteRegionId}
                sortColumnId={sortColumnId}
              />
            </div>

            <div className="block lg:hidden flex-1 min-h-0 overflow-y-auto">
              <RegionsCards
                items={regions}
                onEdit={openEdit}
                onCopy={handleCopy}
                onDelete={setDeleteRegionId}
                highlightedId={highlightedRegionId}
                isFetching={isFetching}
                isLoading={isLoading}
                sortColumnId={sortColumnId}
              />
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center text-muted-foreground py-12 text-center px-4 h-full">
            <ListFilter className="h-12 w-12 mb-4 opacity-20" />
            <p className="text-lg font-medium">
              {totalActiveFilters > 0 || search ? "По вашему запросу ничего не найдено" : "Регионов пока нет"}
            </p>
            <p className="text-sm mb-4">
              {totalActiveFilters > 0 || search ? "Попробуйте изменить параметры поиска или фильтры" : "Как только появятся регионы, они отобразятся здесь"}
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

      <EditRegionModal
        open={isModalOpen}
        onOpenChange={handleModalClose}
        initialData={editingRegion}
        onSaved={handleRegionSaved}
        readOnly={readOnly}
        readOnlyReason={readOnlyReason}
      />

      {isCopyOpen && copyFromData && (
        <EditRegionModal
          key={`copy-${copyFromData.id}`}
          open={isCopyOpen}
          onOpenChange={handleCopyModalClose}
          initialData={null}
          copyFromData={copyFromData}
          onSaved={handleRegionSaved}
          readOnly={false}
        />
      )}

      <AlertDialog open={!!deleteRegionId} onOpenChange={(open) => !open && setDeleteRegionId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить регион?</AlertDialogTitle>
            <AlertDialogDescription>
              Регион будет удалён. Ссылки на него в других документах могут стать недействительными.
              Это действие нельзя отменить.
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