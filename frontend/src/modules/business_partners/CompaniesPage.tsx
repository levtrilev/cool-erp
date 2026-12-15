// frontend/src/modules/business_partners/companies/CompaniesPage.tsx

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
import { ListFilter, X, Loader2, Trash2 } from "lucide-react";
import { useMediaQuery } from "usehooks-ts";

// ✅ Orval-хуки
import {
  useListCompaniesBusinessPartnersCompaniesGet,
  useDeleteCompanyBusinessPartnersCompaniesCompanyIdDelete,
  useAcquireCompanyLockBusinessPartnersCompaniesCompanyIdLockPost,
  useReleaseCompanyLockBusinessPartnersCompaniesCompanyIdLockDelete,
} from "@/api/generated/business-partners-companies/business-partners-companies";
import type { BpCompanyResponseSchema } from "@/api/generated/coolERP.schemas";
import { SortOrder } from "@/api/generated/coolERP.schemas";
import { type ColumnState, type ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import { useTablePreferences } from "@/lib/ui-preferences/useTablePreferences";

// ✅ Наши компоненты
import { EditCompanyModal } from "./EditCompanyModal";
import { CompaniesTable } from "./components/CompaniesTable";
import { CompaniesCards } from "./components/CompaniesCards";
import { CompaniesHeader } from "./CompaniesHeader";
import { COLUMNS } from "./companies.constants";
import {
  type CompaniesTableViewState,
  type CompaniesQueryFilters,
  COMPANIES_TABLE_DEFAULT_STATE,
  toStoredCompanies,
  fromStoredCompanies,
  locateRecord,
} from "./companies.utils";

export function CompaniesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const isMobile = useMediaQuery("(max-width: 1023px)");

  const {
    state: viewState,
    setState: setViewState,
    isRestored,
  } = useTablePreferences<CompaniesTableViewState>({
    tableKey: "companies",
    defaultState: COMPANIES_TABLE_DEFAULT_STATE,
    toStored: toStoredCompanies,
    fromStored: fromStoredCompanies,
  });

  const columnStates: ColumnStates = viewState.columnStates;
  const search: string = viewState.search;
  const page: number = viewState.page;
  const pageSize = viewState.pageSize;

  const [jumpInput, setJumpInput] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [deleteCompanyId, setDeleteCompanyId] = useState<string | null>(null);
  const [highlightedCompanyId, setHighlightedCompanyId] = useState<string | null>(null);
  const [copyingCompany, setCopyingCompany] = useState<BpCompanyResponseSchema | null>(null);
  const [isCopyOpen, setIsCopyOpen] = useState(false);

  const { widths, handleMouseDown, resetWidths } = useResizableColumns(
    COLUMNS,
    "companies-table-widths",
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
    defaultColumnStates: COMPANIES_TABLE_DEFAULT_STATE.columnStates,
    search,
    onSearchChange: (s) => setViewState((prev) => ({ ...prev, search: s })),
    onColumnStatesChange: (states) => setViewState((prev) => ({ ...prev, columnStates: states })),
    onPageReset: () => setPage(1),
    // ✅ Сбрасываем ВСЁ состояние (включая pageSize) при клике на «Сбросить фильтры»
    onResetAll: () => setViewState(COMPANIES_TABLE_DEFAULT_STATE),
    storageKey: "companies",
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
  const queryFilters: CompaniesQueryFilters = useMemo(
    () => ({
      search: search || undefined,
      sort_by: (sortColumnId as CompaniesQueryFilters["sort_by"]) || undefined,
      sort_order:
        sortDirection === "desc"
          ? SortOrder.desc
          : sortDirection === "asc"
            ? SortOrder.asc
            : undefined,
      filter_section_id: headerFilters.sectionId,
      filter_region_id: headerFilters.regionId,
      filter_is_customer: headerFilters.status === "customer" ? true : undefined,
      filter_is_supplier: headerFilters.status === "supplier" ? true : undefined,
      filter_updated_from: headerFilters.dateRange?.from
        ? startOfDay(headerFilters.dateRange.from).toISOString()
        : undefined,
      filter_updated_to: headerFilters.dateRange?.to
        ? endOfDay(headerFilters.dateRange.to).toISOString()
        : undefined,
    }),
    [search, sortColumnId, sortDirection, headerFilters],
  );

  const { data, isLoading, isFetching, refetch } = useListCompaniesBusinessPartnersCompaniesGet(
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

  const deleteMutation = useDeleteCompanyBusinessPartnersCompaniesCompanyIdDelete();
  const acquireLockMutation = useAcquireCompanyLockBusinessPartnersCompaniesCompanyIdLockPost();
  const releaseLockMutation = useReleaseCompanyLockBusinessPartnersCompaniesCompanyIdLockDelete();

  // ✅ Универсальный хук для модалки и блокировок
  const {
    isModalOpen,
    editingItem: editingCompany,
    readOnly,
    readOnlyReason,
    openEdit,
    openCreate,
    handleModalClose,
  } = useDocumentModal<BpCompanyResponseSchema>({
    entityName: "Компания",
    acquireLockFn: (args) => acquireLockMutation.mutateAsync({ companyId: args.id }),
    releaseLockFn: (args) => releaseLockMutation.mutateAsync({ companyId: args.id }),
  });

  // ✅ Снятие блокировки при закрытии вкладки
  useReleaseLockOnUnload({
    isOpen: isModalOpen,
    docId: editingCompany?.id,
    readOnly: readOnly,
    apiBaseUrl: "/api/v1/business-partners/companies",
  });

  const companies = data?.data?.items ?? [];
  const total = data?.data?.total ?? 0;
  const totalPages: number = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    if (!isRestored || data === undefined) return;
    if (page > totalPages) setPage(totalPages);
  }, [isRestored, data, page, totalPages, setPage]);

  useEffect(() => {
    if (highlightedCompanyId) {
      const timer = setTimeout(() => setHighlightedCompanyId(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [highlightedCompanyId]);

  const handleCompanySaved = useCallback(
    async (newId: string, newName: string) => {
      await queryClient.invalidateQueries({ queryKey: ["business-partners-companies"] });
      const refreshed = await refetch();
      const currentItems = refreshed.data?.data?.items ?? [];

      if (currentItems.some((item) => item.id === newId)) {
        setHighlightedCompanyId(newId);
        toast({ title: "Сохранено", description: `Компания "${newName}" обновлена` });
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
                setHighlightedCompanyId(newId);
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
    if (!deleteCompanyId) return;
    try {
      await deleteMutation.mutateAsync({ companyId: deleteCompanyId });
      await refetch();
      setDeleteCompanyId(null);
      toast({ title: "Компания удалена" });
    } catch (error: unknown) {
      const err = error as { response?: { status?: number; data?: { detail?: string } } };
      toast({
        variant: "destructive",
        title: "Ошибка удаления",
        description: err?.response?.status === 423
          ? "Компания заблокирована другим пользователем и не может быть удалена"
          : err?.response?.data?.detail || "Не удалось удалить компанию",
      });
    }
  };

  const openCopy = (item: BpCompanyResponseSchema) => {
    setCopyingCompany(item);
    setIsCopyOpen(true);
  };

  const handleCopyModalOpenChange = (open: boolean) => {
    setIsCopyOpen(open);
    if (!open) setCopyingCompany(null);
  };

  return (
    <div className="flex flex-col h-full gap-4 overflow-hidden">
      <div className="shrink-0">
        <CompaniesHeader
          searchInput={searchInput}
          onSearchInputChange={setSearchInput}
          total={total}
          isLoading={isFetching}
          onRefresh={refetch}
          onCreate={openCreate}
          activeFiltersCount={totalActiveFilters}
          onResetFilters={resetAllFilters}
          onResetWidths={resetWidths}

          sectionIdFilter={headerFilters.sectionId}
          onSectionIdFilterChange={(v) => setFilter("sectionId", v)}
          regionIdFilter={headerFilters.regionId}
          onRegionIdFilterChange={(v) => setFilter("regionId", v)}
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
        ) : companies.length ? (
          <>
            <div className="hidden lg:block w-full h-full">
              <CompaniesTable
                items={companies}
                isFetching={isFetching}
                isLoading={isLoading}
                widths={widths}
                handleMouseDown={handleMouseDown}
                columnStates={columnStates}
                handleColumnChange={handleColumnChange}
                highlightedId={highlightedCompanyId}
                onEdit={openEdit}
                onCopy={openCopy}
                onDelete={setDeleteCompanyId}
                sortColumnId={sortColumnId}
              />
            </div>

            <div className="block lg:hidden flex-1 min-h-0 overflow-y-auto">
              <CompaniesCards
                items={companies}
                onEdit={openEdit}
                onCopy={openCopy}
                onDelete={setDeleteCompanyId}
                highlightedId={highlightedCompanyId}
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
              {totalActiveFilters > 0 || search ? "По вашему запросу ничего не найдено" : "Контрагентов пока нет"}
            </p>
            <p className="text-sm mb-4">
              {totalActiveFilters > 0 || search ? "Попробуйте изменить параметры поиска или фильтры" : "Как только появятся контрагенты, они отобразятся здесь"}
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

      <EditCompanyModal
        open={isModalOpen}
        onOpenChange={handleModalClose}
        initialData={editingCompany}
        onSaved={handleCompanySaved}
        readOnly={readOnly}
        readOnlyReason={readOnlyReason}
      />

      {isCopyOpen && copyingCompany && (
        <EditCompanyModal
          key={`copy-${copyingCompany.id}`}
          open={isCopyOpen}
          onOpenChange={handleCopyModalOpenChange}
          initialData={null}
          copyFromData={copyingCompany}
          onSaved={handleCompanySaved}
          readOnly={false}
        />
      )}

      <AlertDialog open={!!deleteCompanyId} onOpenChange={(open) => !open && setDeleteCompanyId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить компанию?</AlertDialogTitle>
            <AlertDialogDescription>
              Компания будет удалена. Связанные документы могут быть затронуты.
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