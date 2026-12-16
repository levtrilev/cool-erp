// frontend/src/core/domains/DomainsPage.tsx
import { useState, useEffect, useMemo, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/components/hooks/useMediaQuery";
import { ListFilter, X, Loader2, Trash2 } from "lucide-react";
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
import { useTableFilters } from "@/lib/ui-preferences/useTableFilters";
import { useTablePreferences } from "@/lib/ui-preferences/useTablePreferences";
import { DocumentListSkeleton } from "@/lib/reusable/DocumentListSkeleton";
import type {
  ColumnState,
  ColumnStates,
} from "@/lib/reusable/ColumnHeaderMenu";
import { DomainSortOrder } from "@/api/generated/coolERP.schemas";

import {
  useGetDomainsDomainsGet,
  useDeleteDomainDomainsDomainIdDelete,
} from "@/api/generated/domains/domains";
import type { DomainResponseSchema } from "@/api/generated/coolERP.schemas";

import { DomainsHeader } from "./DomainsHeader";
import { DomainsTable } from "./components/DomainsTable";
import { DomainsCards } from "./components/DomainsCards";
import { EditDomainModal } from "./EditDomainModal";
import {
  COLUMNS,
  SORT_FIELD_BY_COLUMN,
  type ColumnId,
} from "./domains.constants";
import {
  type DomainsTableViewState,
  type DomainsQueryFilters,
  DOMAINS_TABLE_DEFAULT_STATE,
  toStoredDomains,
  fromStoredDomains,
  locateRecord,
} from "./domains.utils";

export const DomainsPage = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const isMobile = useMediaQuery("(max-width: 1023px)");

  const {
    state: viewState,
    setState: setViewState,
    isRestored,
  } = useTablePreferences<DomainsTableViewState>({
    tableKey: "domains",
    defaultState: DOMAINS_TABLE_DEFAULT_STATE,
    toStored: toStoredDomains,
    fromStored: fromStoredDomains,
  });

  const columnStates: ColumnStates<ColumnId> = viewState.columnStates;
  const search = viewState.search;
  const page = viewState.page;
  const pageSize = viewState.pageSize;

  const [jumpInput, setJumpInput] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string | undefined>(
    undefined,
  );

  const [deleteDomainId, setDeleteDomainId] = useState<string | null>(null);
  const [highlightedDomainId, setHighlightedDomainId] = useState<string | null>(
    null,
  );

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDomain, setEditingDomain] =
    useState<DomainResponseSchema | null>(null);

  const [copyingDomain, setCopyingDomain] =
    useState<DomainResponseSchema | null>(null);
  const [isCopyOpen, setIsCopyOpen] = useState(false);

  // ✅ COLUMNS as const → TId = TableColumnId (включая "actions")
  const { widths, handleMouseDown, resetWidths } = useResizableColumns(
    COLUMNS,
    "domains-table-widths-v3",
  );

  const setPage = useCallback(
    (next: number) => setViewState((prev) => ({ ...prev, page: next })),
    [setViewState],
  );

  const {
    searchInput,
    setSearchInput,
    resetAllFilters,
    totalActiveFilters,
  } = useTableFilters({
    columnStates,
    defaultColumnStates: DOMAINS_TABLE_DEFAULT_STATE.columnStates,
    search,
    onSearchChange: (s) => setViewState((prev) => ({ ...prev, search: s })),
    onColumnStatesChange: (states) =>
      setViewState((prev) => ({ ...prev, columnStates: states })),
    onPageReset: () => setPage(1),
    onResetAll: () => {
      setViewState(DOMAINS_TABLE_DEFAULT_STATE);
      setStatusFilter(undefined);
    },
    storageKey: "domains",
  });

  // ✅ Считаем общее количество фильтров (из хука + статус)
  const totalFilters = totalActiveFilters + (statusFilter ? 1 : 0);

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

  const queryFilters: DomainsQueryFilters = useMemo(
    () => ({
      search: search || undefined,
      // ✅ Точечный каст, без as any (гайд п.10)
      sort_by: sortColumnId
        ? (SORT_FIELD_BY_COLUMN[
          sortColumnId
        ] as DomainsQueryFilters["sort_by"])
        : undefined,
      sort_order: sortColumnId
        ? sortDirection === "desc"
          ? DomainSortOrder.desc
          : DomainSortOrder.asc
        : undefined,
      filter_is_active:
        statusFilter === "active"
          ? true
          : statusFilter === "inactive"
            ? false
            : undefined,
    }),
    [search, sortColumnId, sortDirection, statusFilter],
  );

  const { data, isLoading, isFetching, refetch } = useGetDomainsDomainsGet(
    { skip: (page - 1) * pageSize, limit: pageSize, ...queryFilters },
    { query: { enabled: isRestored, placeholderData: (prev) => prev } },
  );

  const deleteMutation = useDeleteDomainDomainsDomainIdDelete();

  useEffect(() => {
    if (highlightedDomainId) {
      const timer = setTimeout(() => setHighlightedDomainId(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [highlightedDomainId]);

  const items = data?.data?.items ?? [];
  const total = data?.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    if (!isRestored || data === undefined) return;
    if (page > totalPages) setPage(totalPages);
  }, [isRestored, data, page, totalPages, setPage]);

  // ✅ handleSaved(id, name?) — единое имя, полные тексты (гайд п.14)
  const handleSaved = useCallback(
    async (id: string, name?: string) => {
      await queryClient.invalidateQueries({ queryKey: ["domains"] });
      const refreshed = await refetch();
      const currentItems = refreshed.data?.data?.items ?? [];

      if (currentItems.some((item) => item.id === id)) {
        setHighlightedDomainId(id);
        toast({
          title: "Сохранено",
          description: name ? `Домен «${name}» сохранён` : undefined,
        });
        return;
      }

      try {
        const location = await locateRecord(id, queryFilters, pageSize);
        if (location === null) {
          toast({
            title: "Сохранено",
            description:
              totalFilters > 0 || search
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
                setHighlightedDomainId(id);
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
      totalFilters,
      search,
    ],
  );

  // ✅ handleDelete — useCallback + finally (гайд п.18, п.30.1, п.30.4)
  const handleDelete = useCallback(async () => {
    if (!deleteDomainId) return;
    try {
      await deleteMutation.mutateAsync({ domainId: deleteDomainId });
      await refetch();
      toast({ title: "Домен удалён" });
    } catch (error: unknown) {
      const err = error as {
        response?: { status?: number; data?: { detail?: string } };
      };
      toast({
        variant: "destructive",
        title: "Ошибка удаления",
        description:
          err?.response?.status === 423
            ? "Домен заблокирован другим пользователем и не может быть удалён"
            : err?.response?.data?.detail || "Не удалось удалить домен",
      });
    } finally {
      // ✅ Диалог закрывается и при ошибке (гайд п.30.4)
      setDeleteDomainId(null);
    }
  }, [deleteDomainId, deleteMutation, refetch, toast]);

  const openEdit = (item: DomainResponseSchema) => {
    setEditingDomain(item);
    setIsModalOpen(true);
  };

  const openCreate = () => {
    setEditingDomain(null);
    setIsModalOpen(true);
  };

  const handleModalClose = (open: boolean) => {
    setIsModalOpen(open);
    if (!open) setEditingDomain(null);
  };

  // ✅ openCopy(item) — единое имя (гайд п.17)
  const openCopy = useCallback((item: DomainResponseSchema) => {
    setCopyingDomain(item);
    setIsCopyOpen(true);
  }, []);

  const handleCopyModalClose = useCallback((open: boolean) => {
    setIsCopyOpen(open);
    if (!open) setCopyingDomain(null);
  }, []);

  // ✅ Empty-state — вынесен в переменную, чтобы переиспользовать в DomainsTable.emptyState
  //    и в мобильной ветке (DomainsCards не имеет emptyState)
  const emptyState = (
    <div className="flex flex-col items-center justify-center text-muted-foreground py-12 text-center px-4">
      <ListFilter className="h-12 w-12 mb-4 opacity-20" />
      <p className="text-lg font-medium">
        {totalFilters > 0 || search
          ? "По вашему запросу ничего не найдено"
          : "Доменов пока нет"}
      </p>
      <p className="text-sm mb-4">
        {totalFilters > 0 || search
          ? "Попробуйте изменить параметры поиска или фильтры"
          : "Как только появятся домены, они отобразятся здесь"}
      </p>
      {(totalFilters > 0 || search) && (
        <Button variant="outline" onClick={resetAllFilters}>
          <X className="h-4 w-4 mr-2" /> Сбросить фильтры
        </Button>
      )}
    </div>
  );

  return (
    <div className="flex flex-col h-full gap-4 overflow-hidden">
      <div className="shrink-0">
        <DomainsHeader
          searchInput={searchInput}
          onSearchInputChange={setSearchInput}
          total={total}
          isLoading={isFetching}
          onRefresh={refetch}
          onCreate={openCreate}
          activeFiltersCount={totalFilters}
          onResetFilters={resetAllFilters}
          onResetWidths={resetWidths}
          statusFilter={statusFilter}
          onStatusFilterChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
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
              <DomainsTable
                items={items}
                isFetching={isFetching}
                widths={widths}
                handleMouseDown={handleMouseDown}
                columnStates={columnStates}
                handleColumnChange={handleColumnChange}
                highlightedId={highlightedDomainId}
                onEdit={openEdit}
                onCopy={openCopy}
                onDelete={setDeleteDomainId}
                emptyState={emptyState}
              />
            </div>
            {/* ✅ overflow-hidden: скроллится только DomainsCards (max-h + overflow-y-auto внутри),
                иначе двойной скролл-контейнер (гайд п.6, п.31) */}
            <div className="block lg:hidden flex-1 min-h-0 overflow-hidden">
              {items.length ? (
                <DomainsCards
                  items={items}
                  isFetching={isFetching}
                  highlightedId={highlightedDomainId}
                  onEdit={openEdit}
                  onCopy={openCopy}
                  onDelete={setDeleteDomainId}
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

      <EditDomainModal
        open={isModalOpen}
        onOpenChange={handleModalClose}
        initialData={editingDomain}
        onSaved={handleSaved}
      />

      {isCopyOpen && copyingDomain && (
        <EditDomainModal
          key={`copy-${copyingDomain.id}`}
          open={isCopyOpen}
          onOpenChange={handleCopyModalClose}
          initialData={null}
          copyFromDomain={copyingDomain}
          onSaved={handleSaved}
        />
      )}

      <AlertDialog
        open={!!deleteDomainId}
        onOpenChange={(open) => !open && setDeleteDomainId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить домен?</AlertDialogTitle>
            {/* ✅ Полный текст (гайд п.18, п.30.3) */}
            <AlertDialogDescription>
              Домен будет помечен как удалённый (мягкое удаление). Останется в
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
};