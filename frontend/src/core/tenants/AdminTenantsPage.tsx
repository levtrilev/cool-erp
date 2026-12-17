// frontend/src/core/tenants/AdminTenantsPage.tsx
import { useState, useEffect, useMemo, useCallback } from "react";
import { useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { useToast } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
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
import { useDocumentModal } from "@/lib/document-form/useDocumentModal";
import { useReleaseLockOnUnload } from "@/lib/document-form/useReleaseLockOnUnload";
import { useTablePreferences } from "@/lib/ui-preferences/useTablePreferences";
import { useTableFilters } from "@/lib/ui-preferences/useTableFilters";
import { DocumentListSkeleton } from "@/lib/reusable/DocumentListSkeleton";
import { ListFilter, X, Loader2, Trash2, AlertCircle } from "lucide-react";
import { useMediaQuery } from "@/components/hooks/useMediaQuery";
import {
  useReadTenantsTenantsGet,
  useDeleteTenantTenantsTenantIdDelete,
} from "@/api/generated/tenants/tenants";
import type { TenantResponseSchema } from "@/api/generated/coolERP.schemas";
import { SortOrder } from "@/api/generated/coolERP.schemas";
import type {
  ColumnState,
  ColumnStates,
} from "@/lib/reusable/ColumnHeaderMenu";

import { TenantsHeader } from "./TenantsHeader";
import { TenantsTable } from "./components/TenantsTable";
import { TenantsCards } from "./components/TenantsCards";
import { EditTenantModal } from "./EditTenantModal";
import {
  COLUMNS,
  SORT_FIELD_BY_COLUMN,
  type ColumnId,
} from "./tenants.constants";
import {
  type TenantsTableViewState,
  type TenantsQueryFilters,
  TENANTS_TABLE_DEFAULT_STATE,
  toStoredTenants,
  fromStoredTenants,
  locateRecord,
} from "./tenants.utils";

export function AdminTenantsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const isMobile = useMediaQuery("(max-width: 1023px)");

  const {
    state: viewState,
    setState: setViewState,
    isRestored,
  } = useTablePreferences<TenantsTableViewState>({
    tableKey: "admin-tenants",
    defaultState: TENANTS_TABLE_DEFAULT_STATE,
    toStored: toStoredTenants,
    fromStored: fromStoredTenants,
  });

  const columnStates: ColumnStates<ColumnId> = viewState.columnStates;
  const search: string = viewState.search;
  const page: number = viewState.page;
  const pageSize = viewState.pageSize;

  const [jumpInput, setJumpInput] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [deleteTenantId, setDeleteTenantId] = useState<string | null>(null);
  const [highlightedTenantId, setHighlightedTenantId] = useState<string | null>(
    null,
  );
  const [copyingTenant, setCopyingTenant] =
    useState<TenantResponseSchema | null>(null);
  const [isCopyOpen, setIsCopyOpen] = useState(false);

  // ✅ COLUMNS as const → TId = TableColumnId (включая "actions")
  const { widths, handleMouseDown, resetWidths } = useResizableColumns(
    COLUMNS,
    "tenants-table-widths",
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
    defaultColumnStates: TENANTS_TABLE_DEFAULT_STATE.columnStates,
    search,
    onSearchChange: (s) => setViewState((prev) => ({ ...prev, search: s })),
    onColumnStatesChange: (states) =>
      setViewState((prev) => ({ ...prev, columnStates: states })),
    onPageReset: () => setPage(1),
    onResetAll: () => setViewState(TENANTS_TABLE_DEFAULT_STATE),
    storageKey: "tenants",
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

  const queryFilters: TenantsQueryFilters = useMemo(
    () => ({
      search: search || undefined,
      is_active:
        headerFilters.isActive === "active"
          ? true
          : headerFilters.isActive === "inactive"
            ? false
            : undefined,
      // ✅ Точечный каст, без as any (гайд п.10)
      sort_by: sortColumnId
        ? (SORT_FIELD_BY_COLUMN[
          sortColumnId
        ] as TenantsQueryFilters["sort_by"])
        : undefined,
      sort_order: sortColumnId
        ? sortDirection === "desc"
          ? SortOrder.desc
          : SortOrder.asc
        : undefined,
    }),
    [search, headerFilters.isActive, sortColumnId, sortDirection],
  );

  const { data, isLoading, isFetching, isError, refetch } =
    useReadTenantsTenantsGet(
      { skip: (page - 1) * pageSize, limit: pageSize, ...queryFilters },
      { query: { enabled: isRestored, placeholderData: keepPreviousData } },
    );

  const deleteMutation = useDeleteTenantTenantsTenantIdDelete();

  const {
    isModalOpen,
    editingItem: editingTenant,
    readOnly,
    readOnlyReason,
    openEdit,
    openCreate,
    handleModalClose,
  } = useDocumentModal<TenantResponseSchema>({
    entityName: "Организация",
    acquireLockFn: async () => ({ data: {} }),
    releaseLockFn: async () => ({ data: {} }),
  });

  useReleaseLockOnUnload({
    isOpen: isModalOpen,
    docId: editingTenant?.id,
    readOnly,
    apiBaseUrl: "/api/v1/tenants",
  });

  const tenants = data?.data?.items ?? [];
  const total = data?.data?.total ?? 0;
  const totalPages: number = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    if (!isRestored || data === undefined) return;
    if (page > totalPages) setPage(totalPages);
  }, [isRestored, data, page, totalPages, setPage]);

  useEffect(() => {
    if (highlightedTenantId) {
      const timer = setTimeout(() => setHighlightedTenantId(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [highlightedTenantId]);

  // ✅ handleSaved(id, name?) — единое имя, полные тексты (гайд п.14)
  const handleSaved = useCallback(
    async (id: string, name?: string) => {
      await queryClient.invalidateQueries({ queryKey: ["tenants"] });
      const refreshed = await refetch();
      const currentItems = refreshed.data?.data?.items ?? [];

      if (currentItems.some((item) => item.id === id)) {
        setHighlightedTenantId(id);
        toast({
          title: "Сохранено",
          description: name ? `Запись «${name}» обновлена` : undefined,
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
                setHighlightedTenantId(id);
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
    if (!deleteTenantId) return;
    try {
      await deleteMutation.mutateAsync({ tenantId: deleteTenantId });
      await refetch();
      toast({ title: "Организация удалена" });
    } catch (error: unknown) {
      const err = error as {
        response?: { status?: number; data?: { detail?: string } };
      };
      toast({
        variant: "destructive",
        title: "Ошибка удаления",
        description:
          err?.response?.status === 423
            ? "Организация заблокирована другим пользователем и не может быть удалена"
            : err?.response?.data?.detail || "Не удалось удалить организацию",
      });
    } finally {
      // ✅ Диалог закрывается и при ошибке (гайд п.30.4)
      setDeleteTenantId(null);
    }
  }, [deleteTenantId, deleteMutation, refetch, toast]);

  // ✅ openCopy(item) — единое имя (гайд п.17)
  const openCopy = useCallback((item: TenantResponseSchema) => {
    setCopyingTenant(item);
    setIsCopyOpen(true);
  }, []);

  const handleCopyModalClose = useCallback((open: boolean) => {
    setIsCopyOpen(open);
    if (!open) setCopyingTenant(null);
  }, []);

  // ✅ Empty-state — вынесен в переменную, чтобы переиспользовать в TenantsTable.emptyState
  //    и в мобильной ветке (TenantsCards не имеет emptyState)
  const emptyState = (
    <div className="flex flex-col items-center justify-center text-muted-foreground py-12 text-center px-4">
      <ListFilter className="h-12 w-12 mb-4 opacity-20" />
      <p className="text-lg font-medium">
        {totalActiveFilters > 0 || search
          ? "По вашему запросу ничего не найдено"
          : "Организаций пока нет"}
      </p>
      <p className="text-sm mb-4">
        {totalActiveFilters > 0 || search
          ? "Попробуйте изменить параметры поиска или фильтры"
          : "Как только появятся организации, они отобразятся здесь"}
      </p>
      {(totalActiveFilters > 0 || search) && (
        <Button variant="outline" onClick={resetAllFilters}>
          <X className="h-4 w-4 mr-2" /> Сбросить фильтры
        </Button>
      )}
    </div>
  );

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center text-muted-foreground py-12 text-center px-4 h-full">
        <AlertCircle className="h-12 w-12 mb-4 text-destructive opacity-80" />
        <p className="text-lg font-medium text-destructive">
          Не удалось загрузить список организаций
        </p>
        <p className="text-sm mb-4">
          Проверьте соединение или попробуйте позже.
        </p>
        <Button variant="outline" onClick={() => refetch()}>
          <Loader2 className="h-4 w-4 mr-2" /> Обновить
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full gap-4 overflow-hidden">
      <div className="shrink-0">
        <TenantsHeader
          searchInput={searchInput}
          onSearchInputChange={setSearchInput}
          total={total}
          isLoading={isFetching}
          onRefresh={refetch}
          onCreate={openCreate}
          activeFiltersCount={totalActiveFilters}
          onResetFilters={resetAllFilters}
          onResetWidths={resetWidths}
          statusFilter={
            headerFilters.isActive as "active" | "inactive" | undefined
          }
          onStatusFilterChange={(v) => setFilter("isActive", v)}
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
              <TenantsTable
                items={tenants}
                isFetching={isFetching}
                widths={widths}
                handleMouseDown={handleMouseDown}
                columnStates={columnStates}
                handleColumnChange={handleColumnChange}
                highlightedId={highlightedTenantId}
                onEdit={openEdit}
                onCopy={openCopy}
                onDelete={setDeleteTenantId}
                emptyState={emptyState}
              />
            </div>
            {/* ✅ overflow-hidden: скроллится только TenantsCards (max-h + overflow-y-auto внутри),
                иначе двойной скролл-контейнер (гайд п.6, п.31) */}
            <div className="block lg:hidden flex-1 min-h-0 overflow-hidden">
              {tenants.length ? (
                <TenantsCards
                  items={tenants}
                  onEdit={openEdit}
                  onCopy={openCopy}
                  onDelete={setDeleteTenantId}
                  highlightedId={highlightedTenantId}
                  isFetching={isFetching}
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

      <EditTenantModal
        open={isModalOpen}
        onOpenChange={handleModalClose}
        initialData={editingTenant}
        onSaved={handleSaved}
        readOnly={readOnly}
        readOnlyReason={readOnlyReason}
      />

      {isCopyOpen && copyingTenant && (
        <EditTenantModal
          key={`copy-${copyingTenant.id}`}
          open={isCopyOpen}
          onOpenChange={handleCopyModalClose}
          initialData={null}
          copyFromTenant={copyingTenant}
          onSaved={handleSaved}
          readOnly={false}
        />
      )}

      <AlertDialog
        open={!!deleteTenantId}
        onOpenChange={(open) => !open && setDeleteTenantId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить организацию?</AlertDialogTitle>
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
