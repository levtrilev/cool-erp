// frontend/src/modules/sales/goods/GoodsPage.tsx
import { useState, useEffect, useMemo, useCallback } from "react";
import { useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { useToast } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
import { startOfDay, endOfDay } from "date-fns";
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
import { useMediaQuery } from "@/components/hooks/useMediaQuery";

import {
  useListGoodsSalesGoodsGet,
  useDeleteGoodsSalesGoodsGoodsIdDelete,
  useAcquireGoodsLockSalesGoodsGoodsIdLockPost,
  useReleaseGoodsLockSalesGoodsGoodsIdLockDelete,
} from "@/api/generated/sales-goods/sales-goods";
import {
  SalesGoodsResponseSchema,
  SortOrder,
} from "@/api/generated/coolERP.schemas";
import {
  type ColumnState,
  type ColumnStates,
} from "@/lib/reusable/ColumnHeaderMenu";
import { useTablePreferences } from "@/lib/ui-preferences/useTablePreferences";

import { EditGoodModal } from "./EditGoodModal";
import { GoodsTable } from "./components/GoodsTable";
import { GoodsCards } from "./components/GoodsCards";
import { GoodsHeader } from "./GoodsHeader";
import {
  COLUMNS,
  SORT_FIELD_BY_COLUMN,
  type ColumnId,
} from "./goods.constants";
import {
  type GoodsTableViewState,
  type GoodsQueryFilters,
  GOODS_TABLE_DEFAULT_STATE,
  toStoredGoods,
  fromStoredGoods,
  locateRecord,
} from "./goods.utils";

export function GoodsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const isMobile = useMediaQuery("(max-width: 1023px)");

  const {
    state: viewState,
    setState: setViewState,
    isRestored,
  } = useTablePreferences<GoodsTableViewState>({
    tableKey: "sales-goods",
    defaultState: GOODS_TABLE_DEFAULT_STATE,
    toStored: toStoredGoods,
    fromStored: fromStoredGoods,
  });

  const columnStates: ColumnStates<ColumnId> = viewState.columnStates;
  const search: string = viewState.search;
  const page: number = viewState.page;
  const pageSize = viewState.pageSize;

  const [jumpInput, setJumpInput] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [deleteGoodId, setDeleteGoodId] = useState<string | null>(null);
  const [highlightedGoodId, setHighlightedGoodId] = useState<string | null>(
    null,
  );
  const [copyingGood, setCopyingGood] =
    useState<SalesGoodsResponseSchema | null>(null);
  const [isCopyOpen, setIsCopyOpen] = useState(false);

  // ✅ COLUMNS as const → TId = TableColumnId (включая "actions")
  const { widths, handleMouseDown, resetWidths } = useResizableColumns(
    COLUMNS,
    "goods-table-widths",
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
    defaultColumnStates: GOODS_TABLE_DEFAULT_STATE.columnStates,
    search,
    onSearchChange: (s) => setViewState((prev) => ({ ...prev, search: s })),
    onColumnStatesChange: (states) =>
      setViewState((prev) => ({ ...prev, columnStates: states })),
    onPageReset: () => setPage(1),
    onResetAll: () => setViewState(GOODS_TABLE_DEFAULT_STATE),
    storageKey: "goods",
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

  const queryFilters: GoodsQueryFilters = useMemo(
    () => ({
      search: search || undefined,
      // ✅ Точечный каст, без as any (гайд п.10)
      sort_by: sortColumnId
        ? (SORT_FIELD_BY_COLUMN[
          sortColumnId
        ] as GoodsQueryFilters["sort_by"])
        : undefined,
      sort_order: sortColumnId
        ? sortDirection === "desc"
          ? SortOrder.desc
          : SortOrder.asc
        : undefined,
      filter_author_id: headerFilters.authorId,
      filter_section_id: headerFilters.sectionId,
      filter_doc_status: headerFilters.status,
      filter_item_type_id: headerFilters.itemTypeId,
      // ✅ updated_at — тип datetime, бэкенд принимает UTC (см. crud.py)
      filter_updated_from: headerFilters.dateRange?.from
        ? startOfDay(headerFilters.dateRange.from).toISOString()
        : undefined,
      filter_updated_to: headerFilters.dateRange?.to
        ? endOfDay(headerFilters.dateRange.to).toISOString()
        : undefined,
    }),
    [search, sortColumnId, sortDirection, headerFilters],
  );

  const { data, isLoading, isFetching, refetch } = useListGoodsSalesGoodsGet(
    { skip: (page - 1) * pageSize, limit: pageSize, ...queryFilters },
    { query: { enabled: isRestored, placeholderData: keepPreviousData } },
  );

  const deleteMutation = useDeleteGoodsSalesGoodsGoodsIdDelete();
  const acquireLockMutation = useAcquireGoodsLockSalesGoodsGoodsIdLockPost();
  const releaseLockMutation = useReleaseGoodsLockSalesGoodsGoodsIdLockDelete();

  const {
    isModalOpen,
    editingItem: editingGood,
    readOnly,
    readOnlyReason,
    openEdit,
    openCreate,
    handleModalClose,
  } = useDocumentModal<SalesGoodsResponseSchema>({
    entityName: "Товар",
    acquireLockFn: (args) =>
      acquireLockMutation.mutateAsync({ goodsId: args.id }),
    releaseLockFn: (args) =>
      releaseLockMutation.mutateAsync({ goodsId: args.id }),
  });

  useReleaseLockOnUnload({
    isOpen: isModalOpen,
    docId: editingGood?.id,
    readOnly: readOnly,
    apiBaseUrl: "/api/v1/sales/goods",
  });

  const goods = data?.data?.items ?? [];
  const total = data?.data?.total ?? 0;
  const totalPages: number = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    if (!isRestored || data === undefined) return;
    if (page > totalPages) setPage(totalPages);
  }, [isRestored, data, page, totalPages, setPage]);

  useEffect(() => {
    if (highlightedGoodId) {
      const timer = setTimeout(() => setHighlightedGoodId(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [highlightedGoodId]);

  // ✅ handleSaved(id, name?) — единое имя, полные тексты (гайд п.14)
  const handleSaved = useCallback(
    async (id: string, name?: string) => {
      await queryClient.invalidateQueries({ queryKey: ["sales-goods"] });
      const refreshed = await refetch();
      const currentItems = refreshed.data?.data?.items ?? [];

      if (currentItems.some((item) => item.id === id)) {
        setHighlightedGoodId(id);
        toast({
          title: "Сохранено",
          description: name ? `Товар «${name}» сохранён` : undefined,
        });
        return;
      }

      try {
        const location = await locateRecord(id, queryFilters, pageSize);
        if (location === null) {
          toast({
            title: "Сохранено",
            description:
              totalActiveFilters > 0 || search
                ? "Запись не отображается в текущем списке: она не подходит под активные фильтры или условия поиска"
                : "Запись не найдена в списке. Обновите страницу",
          });
          return;
        }

        toast({
          title: "Сохранено",
          description: `Запись «${name ?? "—"}» теперь на странице ${location.page} (позиция ${location.position})`,
          action: (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPage(location.page);
                setHighlightedGoodId(id);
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
          description:
            err?.response?.data?.detail ||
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
    if (!deleteGoodId) return;
    try {
      await deleteMutation.mutateAsync({ goodsId: deleteGoodId });
      await refetch();
      toast({ title: "Товар удалён" });
    } catch (error: unknown) {
      const err = error as {
        response?: { status?: number; data?: { detail?: string } };
      };
      toast({
        variant: "destructive",
        title: "Ошибка удаления",
        description:
          err?.response?.status === 423
            ? "Товар заблокирован другим пользователем и не может быть удалён"
            : err?.response?.data?.detail || "Не удалось удалить товар",
      });
    } finally {
      // ✅ Диалог закрывается и при ошибке (гайд п.30.4)
      setDeleteGoodId(null);
    }
  }, [deleteGoodId, deleteMutation, refetch, toast]);

  // ✅ openCopy(item) — единое имя (гайд п.17)
  const openCopy = useCallback((item: SalesGoodsResponseSchema) => {
    setCopyingGood(item);
    setIsCopyOpen(true);
  }, []);

  const handleCopyModalClose = useCallback((open: boolean) => {
    setIsCopyOpen(open);
    if (!open) setCopyingGood(null);
  }, []);

  // ✅ Empty-state — вынесен в переменную, чтобы переиспользовать в GoodsTable.emptyState
  //    и в мобильной ветке (GoodsCards не имеет emptyState)
  const emptyState = (
    <div className="flex flex-col items-center justify-center text-muted-foreground py-12 text-center px-4">
      <ListFilter className="h-12 w-12 mb-4 opacity-20" />
      <p className="text-lg font-medium">
        {totalActiveFilters > 0 || search
          ? "По вашему запросу ничего не найдено"
          : "Товаров пока нет"}
      </p>
      <p className="text-sm mb-4">
        {totalActiveFilters > 0 || search
          ? "Попробуйте изменить параметры поиска или фильтры"
          : "Как только появятся товары, они отобразятся здесь"}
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
        <GoodsHeader
          searchInput={searchInput}
          onSearchInputChange={setSearchInput}
          total={total}
          isLoading={isFetching}
          onRefresh={refetch}
          onCreate={openCreate}
          activeFiltersCount={totalActiveFilters}
          onResetFilters={resetAllFilters}
          onResetWidths={resetWidths}
          itemTypeIdFilter={headerFilters.itemTypeId}
          onItemTypeIdFilterChange={(v) => setFilter("itemTypeId", v)}
          authorIdFilter={headerFilters.authorId}
          onAuthorIdFilterChange={(v) => setFilter("authorId", v)}
          sectionIdFilter={headerFilters.sectionId}
          onSectionIdFilterChange={(v) => setFilter("sectionId", v)}
          statusFilter={headerFilters.status}
          onStatusFilterChange={(v) => setFilter("status", v)}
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
              <GoodsTable
                items={goods}
                isFetching={isFetching}
                widths={widths}
                handleMouseDown={handleMouseDown}
                columnStates={columnStates}
                handleColumnChange={handleColumnChange}
                highlightedId={highlightedGoodId}
                onEdit={openEdit}
                onCopy={openCopy}
                onDelete={setDeleteGoodId}
                sortColumnId={sortColumnId}
                emptyState={emptyState}
              />
            </div>
            {/* ✅ overflow-hidden: скроллится только GoodsCards (max-h + overflow-y-auto внутри),
                иначе двойной скролл-контейнер (гайд п.6, п.31) */}
            <div className="block lg:hidden flex-1 min-h-0 overflow-hidden">
              {goods.length ? (
                <GoodsCards
                  items={goods}
                  onEdit={openEdit}
                  onCopy={openCopy}
                  onDelete={setDeleteGoodId}
                  highlightedId={highlightedGoodId}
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

      <EditGoodModal
        open={isModalOpen}
        onOpenChange={handleModalClose}
        initialData={editingGood}
        onSaved={handleSaved}
        readOnly={readOnly}
        readOnlyReason={readOnlyReason}
      />

      {isCopyOpen && copyingGood && (
        <EditGoodModal
          key={`copy-${copyingGood.id}`}
          open={isCopyOpen}
          onOpenChange={handleCopyModalClose}
          initialData={null}
          copyFromGood={copyingGood}
          onSaved={handleSaved}
          readOnly={false}
        />
      )}

      <AlertDialog
        open={!!deleteGoodId}
        onOpenChange={(open) => !open && setDeleteGoodId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить товар?</AlertDialogTitle>
            {/* ✅ Полный текст (гайд п.18, п.30.3) */}
            <AlertDialogDescription>
              Товар будет помечен как удалённый (мягкое удаление). Останется в
              БД для аудита, но перестанет отображаться в списках.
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