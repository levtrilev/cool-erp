// frontend/src/modules/sales/item_types/ItemTypesPage.tsx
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
import { Pagination } from "@/lib/reusable/DocumentTable/Pagination";
import { useReleaseLockOnUnload } from "@/lib/document-form/useReleaseLockOnUnload";
import { useDocumentModal } from "@/lib/document-form/useDocumentModal";
import { useTableFilters } from "@/lib/ui-preferences/useTableFilters";
import { DocumentListSkeleton } from "@/lib/reusable/DocumentTable/DocumentListSkeleton";
import { ListFilter, X, Loader2, Trash2 } from "lucide-react";
import { useMediaQuery } from "@/components/hooks/useMediaQuery";

import {
  useGetSalesItemTypesSalesItemTypesGet,
  useDeleteSalesItemTypeSalesItemTypesItemTypeIdDelete,
  useAcquireSalesItemTypeLockSalesItemTypesItemTypeIdLockPost,
  useReleaseSalesItemTypeLockSalesItemTypesItemTypeIdLockDelete,
  getItemTypePositionSalesItemTypesItemTypeIdPositionGet,
} from "@/api/generated/sales-item-types/sales-item-types";
import type { SalesItemTypeResponseSchema } from "@/api/generated/coolERP.schemas";
import { SortOrder } from "@/api/generated/coolERP.schemas";
import {
  type ColumnState,
  type ColumnStates,
} from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";
import { useTablePreferences } from "@/lib/ui-preferences/useTablePreferences";

import { EditItemTypeModal } from "./EditItemTypeModal";
import { ItemTypesHeader } from "./ItemTypesHeader";
import { ItemTypesTable } from "./components/ItemTypesTable";
import { ItemTypesCards } from "./components/ItemTypesCards";
import {
  COLUMNS,
  SORT_FIELD_BY_COLUMN,
  type ColumnId,
} from "./item-types.constants";
import {
  type ItemTypesTableViewState,
  type ItemTypesQueryFilters,
  ITEM_TYPES_TABLE_DEFAULT_STATE,
  toStoredItemTypes,
  fromStoredItemTypes,
} from "./item-types.utils";

// ✅ Тип query-параметров эндпоинта позиции (ревизия №18)
type ItemTypePositionParams = NonNullable<
  Parameters<typeof getItemTypePositionSalesItemTypesItemTypeIdPositionGet>[1]
>;

export function ItemTypesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const isMobile = useMediaQuery("(max-width: 1023px)");

  const {
    state: viewState,
    setState: setViewState,
    isRestored,
  } = useTablePreferences<ItemTypesTableViewState>({
    tableKey: "sales-item-types",
    defaultState: ITEM_TYPES_TABLE_DEFAULT_STATE,
    toStored: toStoredItemTypes,
    fromStored: fromStoredItemTypes,
  });

  const columnStates: ColumnStates<ColumnId> = viewState.columnStates;
  const search: string = viewState.search;
  const page: number = viewState.page;
  const pageSize = viewState.pageSize;

  const [jumpInput, setJumpInput] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [deleteItemTypeId, setDeleteItemTypeId] = useState<string | null>(null);
  const [highlightedItemTypeId, setHighlightedItemTypeId] = useState<
    string | null
  >(null);
  const [copyingItemType, setCopyingItemType] =
    useState<SalesItemTypeResponseSchema | null>(null);
  const [isCopyOpen, setIsCopyOpen] = useState(false);

  // ✅ COLUMNS as const → TId = TableColumnId (включая "actions")
  const { widths, handleMouseDown, resetWidths } = useResizableColumns(
    COLUMNS,
    "sales-item-types-table-widths",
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
    defaultColumnStates: ITEM_TYPES_TABLE_DEFAULT_STATE.columnStates,
    search,
    onSearchChange: (s) => setViewState((prev) => ({ ...prev, search: s })),
    onColumnStatesChange: (states) =>
      setViewState((prev) => ({ ...prev, columnStates: states })),
    onPageReset: () => setPage(1),
    onResetAll: () => setViewState(ITEM_TYPES_TABLE_DEFAULT_STATE),
    storageKey: "item-types",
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

  const queryFilters: ItemTypesQueryFilters = useMemo(
    () => ({
      search: search || undefined,
      // ✅ Точечный каст, без as any (гайд п.10)
      sort_by: sortColumnId
        ? (SORT_FIELD_BY_COLUMN[
          sortColumnId
        ] as ItemTypesQueryFilters["sort_by"])
        : undefined,
      sort_order: sortColumnId
        ? sortDirection === "desc"
          ? SortOrder.desc
          : SortOrder.asc
        : undefined,
      filter_item_class: headerFilters.itemClass,
      filter_section_id: headerFilters.sectionId,
      filter_author_id: headerFilters.authorId,
      filter_doc_status: headerFilters.status,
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

  const { data, isLoading, isFetching, refetch } =
    useGetSalesItemTypesSalesItemTypesGet(
      { skip: (page - 1) * pageSize, limit: pageSize, ...queryFilters },
      { query: { enabled: isRestored, placeholderData: keepPreviousData } },
    );

  const deleteMutation = useDeleteSalesItemTypeSalesItemTypesItemTypeIdDelete();
  const acquireLockMutation =
    useAcquireSalesItemTypeLockSalesItemTypesItemTypeIdLockPost();
  const releaseLockMutation =
    useReleaseSalesItemTypeLockSalesItemTypesItemTypeIdLockDelete();

  // ✅ Стабильные ссылки для useDocumentModal → openEdit стабилен → RENDER_BY_ID/columns не пересоздаются (гайд п.29)
  const acquireLock = useCallback(
    (args: { id: string }) =>
      acquireLockMutation.mutateAsync({ itemTypeId: args.id }),
    [acquireLockMutation],
  );
  const releaseLock = useCallback(
    (args: { id: string }) =>
      releaseLockMutation.mutateAsync({ itemTypeId: args.id }),
    [releaseLockMutation],
  );

  const {
    isModalOpen,
    editingItem: editingItemType,
    readOnly,
    readOnlyReason,
    openEdit,
    openCreate,
    handleModalClose,
  } = useDocumentModal<SalesItemTypeResponseSchema>({
    entityName: "Тип номенклатуры",
    acquireLockFn: acquireLock,
    releaseLockFn: releaseLock,
  });

  useReleaseLockOnUnload({
    isOpen: isModalOpen,
    docId: editingItemType?.id,
    readOnly: readOnly,
    apiBaseUrl: "/api/v1/sales/item-types",
  });

  const items = data?.data?.items ?? [];
  const total = data?.data?.total ?? 0;
  const totalPages: number = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    if (!isRestored || data === undefined) return;
    if (page > totalPages) setPage(totalPages);
  }, [isRestored, data, page, totalPages, setPage]);

  useEffect(() => {
    if (highlightedItemTypeId) {
      const timer = setTimeout(() => setHighlightedItemTypeId(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [highlightedItemTypeId]);

  // ✅ handleSaved(id, name?) — серверная позиция (ревизия №18, гайд п.14, п.32)
  const handleSaved = useCallback(
    async (id: string, name?: string): Promise<void> => {
      await queryClient.invalidateQueries({ queryKey: ["sales-item-types"] });
      const refreshed = await refetch();
      const currentItems: SalesItemTypeResponseSchema[] =
        refreshed.data?.data?.items ?? [];

      if (currentItems.some((item) => item.id === id)) {
        setHighlightedItemTypeId(id);
        toast({
          title: "Сохранено",
          description: name ? `Тип «${name}» сохранён` : undefined,
        });
        return;
      }

      try {
        // ✅ Позиционные аргументы: itemTypeId, затем query-параметры.
        // Явная аннотация проверяет на этапе компиляции, что набор параметров
        // позиции совпадает с набором параметров списка (инвариант №18).
        const positionParams: ItemTypePositionParams = queryFilters;
        const res = await getItemTypePositionSalesItemTypesItemTypeIdPositionGet(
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
          description: `Запись «${name ?? "—"}» на странице ${targetPage} из ${totalPagesFromPos} (позиция ${position + 1})`,
          action: (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPage(targetPage);
                setHighlightedItemTypeId(id);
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
    if (!deleteItemTypeId) return;
    try {
      await deleteMutation.mutateAsync({ itemTypeId: deleteItemTypeId });
      await refetch();
      toast({ title: "Тип номенклатуры удалён" });
    } catch (error: unknown) {
      const err = error as {
        response?: { status?: number; data?: { detail?: string } };
      };
      toast({
        variant: "destructive",
        title: "Ошибка удаления",
        description:
          err?.response?.status === 423
            ? "Тип номенклатуры заблокирован другим пользователем и не может быть удалён"
            : err?.response?.data?.detail || "Не удалось удалить",
      });
    } finally {
      // ✅ Диалог закрывается и при ошибке (гайд п.30.4)
      setDeleteItemTypeId(null);
    }
  }, [deleteItemTypeId, deleteMutation, refetch, toast]);

  // ✅ openCopy(item) — единое имя (гайд п.17)
  const openCopy = useCallback((item: SalesItemTypeResponseSchema) => {
    setCopyingItemType(item);
    setIsCopyOpen(true);
  }, []);

  const handleCopyModalClose = useCallback((open: boolean) => {
    setIsCopyOpen(open);
    if (!open) setCopyingItemType(null);
  }, []);

  // ✅ Empty-state — вынесен в переменную, чтобы переиспользовать в ItemTypesTable.emptyState
  //    и в мобильной ветке (ItemTypesCards не имеет emptyState)
  const emptyState = (
    <div className="flex flex-col items-center justify-center text-muted-foreground py-12 text-center px-4">
      <ListFilter className="h-12 w-12 mb-4 opacity-20" />
      <p className="text-lg font-medium">
        {totalActiveFilters > 0 || search
          ? "По вашему запросу ничего не найдено"
          : "Типов номенклатуры пока нет"}
      </p>
      <p className="text-sm mb-4">
        {totalActiveFilters > 0 || search
          ? "Попробуйте изменить параметры поиска или фильтры"
          : "Как только появятся типы номенклатуры, они отобразятся здесь"}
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
        <ItemTypesHeader
          searchInput={searchInput}
          onSearchInputChange={setSearchInput}
          total={total}
          isLoading={isFetching}
          onRefresh={refetch}
          onCreate={openCreate}
          activeFiltersCount={totalActiveFilters}
          onResetFilters={resetAllFilters}
          onResetWidths={resetWidths}
          itemClassFilter={headerFilters.itemClass}
          onItemClassFilterChange={(v) => setFilter("itemClass", v)}
          sectionIdFilter={headerFilters.sectionId}
          onSectionIdFilterChange={(v) => setFilter("sectionId", v)}
          authorIdFilter={headerFilters.authorId}
          onAuthorIdFilterChange={(v) => setFilter("authorId", v)}
          statusFilter={headerFilters.status}
          onStatusFilterChange={(v) => setFilter("status", v)}
          dateRange={headerFilters.dateRange}
          onDateRangeChange={(r) => setFilter("dateRange", r)}
          isMobile={isMobile}
          filtersOpen={filtersOpen}
          onToggleFilters={() => setFiltersOpen((v) => !v)}
        />
      </div>

      <div className="flex-1 min-h-0 overflow-hidden">
        {!isRestored || isLoading ? (
          <DocumentListSkeleton rows={5} />
        ) : isMobile ? (
          items.length ? (
            <ItemTypesCards
              items={items}
              onEdit={openEdit}
              onCopy={openCopy}
              onDelete={setDeleteItemTypeId}
              highlightedId={highlightedItemTypeId}
              isFetching={isFetching}
              sortColumnId={sortColumnId}
            />
          ) : (
            <div className="h-full flex items-center justify-center">
              {emptyState}
            </div>
          )
        ) : (
          <ItemTypesTable
            items={items}
            isFetching={isFetching}
            widths={widths}
            handleMouseDown={handleMouseDown}
            columnStates={columnStates}
            handleColumnChange={handleColumnChange}
            highlightedId={highlightedItemTypeId}
            onEdit={openEdit}
            onCopy={openCopy}
            onDelete={setDeleteItemTypeId}
            sortColumnId={sortColumnId}
            emptyState={emptyState}
          />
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

      <EditItemTypeModal
        open={isModalOpen}
        onOpenChange={handleModalClose}
        initialData={editingItemType}
        onSaved={handleSaved}
        readOnly={readOnly}
        readOnlyReason={readOnlyReason}
      />

      {isCopyOpen && copyingItemType && (
        <EditItemTypeModal
          key={`copy-${copyingItemType.id}`}
          open={isCopyOpen}
          onOpenChange={handleCopyModalClose}
          initialData={null}
          copyFromItemType={copyingItemType}
          onSaved={handleSaved}
          readOnly={false}
        />
      )}

      <AlertDialog
        open={!!deleteItemTypeId}
        onOpenChange={(open) => !open && setDeleteItemTypeId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить тип номенклатуры?</AlertDialogTitle>
            {/* ✅ Полный текст (гайд п.18, п.30.3) */}
            <AlertDialogDescription>
              Запись будет помечена как удалённая (мягкое удаление). Останется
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