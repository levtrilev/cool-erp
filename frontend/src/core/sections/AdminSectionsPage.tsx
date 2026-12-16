// frontend/src/core/sections/AdminSectionsPage.tsx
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
  useGetSectionsSectionsGet,
  useDeleteSectionSectionsSectionIdDelete,
} from "@/api/generated/sections/sections";
import { useGetCurrentUserAuthUserGet } from "@/api/generated/authentication/authentication";
import type { SectionResponseSchema } from "@/api/generated/coolERP.schemas";
import type {
  ColumnState,
  ColumnStates,
} from "@/lib/reusable/ColumnHeaderMenu";
import { SortOrder } from "@/api/generated/coolERP.schemas";
import { SectionsHeader } from "./SectionsHeader";
import { SectionsTable } from "./components/SectionsTable";
import { SectionsCards } from "./components/SectionsCards";
import { EditSectionModal } from "./EditSectionModal";
import {
  COLUMNS,
  SORT_FIELD_BY_COLUMN,
  type ColumnId,
} from "./sections.constants";
import {
  type SectionsTableViewState,
  type SectionsQueryFilters,
  SECTIONS_TABLE_DEFAULT_STATE,
  toStoredSections,
  fromStoredSections,
  locateRecord,
} from "./sections.utils";

export function AdminSectionsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const isMobile = useMediaQuery("(max-width: 1023px)");

  const { data: currentUser } = useGetCurrentUserAuthUserGet();
  const canManageSections =
    currentUser?.data?.is_admin === true ||
    currentUser?.data?.is_superadmin === true;

  const {
    state: viewState,
    setState: setViewState,
    isRestored,
  } = useTablePreferences<SectionsTableViewState>({
    tableKey: "admin-sections",
    defaultState: SECTIONS_TABLE_DEFAULT_STATE,
    toStored: toStoredSections,
    fromStored: fromStoredSections,
  });

  const columnStates: ColumnStates<ColumnId> = viewState.columnStates;
  const search: string = viewState.search;
  const page: number = viewState.page;
  const pageSize = viewState.pageSize;

  const [jumpInput, setJumpInput] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [deleteSectionId, setDeleteSectionId] = useState<string | null>(null);
  const [highlightedSectionId, setHighlightedSectionId] = useState<
    string | null
  >(null);

  // ✅ Стейты для копирования
  const [copyingSection, setCopyingSection] =
    useState<SectionResponseSchema | null>(null);
  const [isCopyOpen, setIsCopyOpen] = useState(false);

  // ✅ COLUMNS as const → TId = TableColumnId (включая "actions")
  const { widths, handleMouseDown, resetWidths } = useResizableColumns(
    COLUMNS,
    "sections-table-widths",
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
    defaultColumnStates: SECTIONS_TABLE_DEFAULT_STATE.columnStates,
    search,
    onSearchChange: (s) => setViewState((prev) => ({ ...prev, search: s })),
    onColumnStatesChange: (states) =>
      setViewState((prev) => ({ ...prev, columnStates: states })),
    onPageReset: () => setPage(1),
    onResetAll: () => setViewState(SECTIONS_TABLE_DEFAULT_STATE),
    storageKey: "sections",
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

  const queryFilters: SectionsQueryFilters = useMemo(
    () => ({
      search: search || undefined,
      filter_section_type: headerFilters.sectionType,
      filter_tenant_id: headerFilters.organizationId,
      // ✅ Точечный каст, без as any (гайд п.10)
      sort_by: sortColumnId
        ? (SORT_FIELD_BY_COLUMN[
          sortColumnId
        ] as SectionsQueryFilters["sort_by"])
        : undefined,
      sort_order: sortColumnId
        ? sortDirection === "desc"
          ? SortOrder.desc
          : SortOrder.asc
        : undefined,
    }),
    [
      search,
      headerFilters.sectionType,
      headerFilters.organizationId,
      sortColumnId,
      sortDirection,
    ],
  );

  const { data, isLoading, isFetching, isError, refetch } =
    useGetSectionsSectionsGet(
      { skip: (page - 1) * pageSize, limit: pageSize, ...queryFilters },
      { query: { enabled: isRestored, placeholderData: keepPreviousData } },
    );

  const deleteMutation = useDeleteSectionSectionsSectionIdDelete();

  const {
    isModalOpen,
    editingItem: editingSection,
    readOnly,
    readOnlyReason,
    openEdit,
    openCreate,
    handleModalClose,
  } = useDocumentModal<SectionResponseSchema>({
    entityName: "Раздел",
    acquireLockFn: async () => ({ data: {} }),
    releaseLockFn: async () => ({ data: {} }),
  });

  useReleaseLockOnUnload({
    isOpen: isModalOpen,
    docId: editingSection?.id,
    readOnly,
    apiBaseUrl: "/api/v1/sections",
  });

  const sections = data?.data?.items ?? [];
  const total = data?.data?.total ?? 0;
  const totalPages: number = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    if (!isRestored || data === undefined) return;
    if (page > totalPages) setPage(totalPages);
  }, [isRestored, data, page, totalPages, setPage]);

  useEffect(() => {
    if (highlightedSectionId) {
      const timer = setTimeout(() => setHighlightedSectionId(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [highlightedSectionId]);

  // ✅ handleSaved(id, name?) — единое имя, полные тексты (гайд п.14)
  const handleSaved = useCallback(
    async (id: string, name?: string) => {
      await queryClient.invalidateQueries({ queryKey: ["sections"] });
      const refreshed = await refetch();
      const currentItems = refreshed.data?.data?.items ?? [];

      if (currentItems.some((item) => item.id === id)) {
        setHighlightedSectionId(id);
        toast({
          title: "Сохранено",
          description: name ? `Раздел «${name}» сохранён` : undefined,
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
                setHighlightedSectionId(id);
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
    if (!deleteSectionId) return;
    try {
      await deleteMutation.mutateAsync({ sectionId: deleteSectionId });
      await refetch();
      toast({ title: "Раздел удалён" });
    } catch (error: unknown) {
      const err = error as {
        response?: { status?: number; data?: { detail?: string } };
      };
      const status = err?.response?.status;
      const detail = err?.response?.data?.detail;

      let message = "Не удалось удалить раздел";
      if (status === 403) message = detail || "Раздел защищён от удаления";
      else if (status === 409)
        message = detail || "Раздел содержит документы и не может быть удалён";
      else if (status === 423)
        message = "Раздел заблокирован другим пользователем";
      else if (detail) message = detail;

      toast({
        variant: "destructive",
        title: "Ошибка удаления",
        description: message,
      });
    } finally {
      // ✅ Диалог закрывается и при ошибке (гайд п.30.4)
      setDeleteSectionId(null);
    }
  }, [deleteSectionId, deleteMutation, refetch, toast]);

  // ✅ openCopy(item) — единое имя (гайд п.17)
  const openCopy = useCallback((item: SectionResponseSchema) => {
    setCopyingSection(item);
    setIsCopyOpen(true);
  }, []);

  const handleCopyModalClose = useCallback((open: boolean) => {
    setIsCopyOpen(open);
    if (!open) setCopyingSection(null);
  }, []);

  // ✅ Empty-state — вынесен в переменную, чтобы переиспользовать в SectionsTable.emptyState
  //    и в мобильной ветке (SectionsCards не имеет emptyState)
  const emptyState = (
    <div className="flex flex-col items-center justify-center text-muted-foreground py-12 text-center px-4">
      <ListFilter className="h-12 w-12 mb-4 opacity-20" />
      <p className="text-lg font-medium">
        {totalActiveFilters > 0 || search
          ? "По вашему запросу ничего не найдено"
          : "Разделов пока нет"}
      </p>
      <p className="text-sm mb-4">
        {totalActiveFilters > 0 || search
          ? "Попробуйте изменить параметры поиска или фильтры"
          : "Как только появятся разделы, они отобразятся здесь"}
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
          Не удалось загрузить список разделов
        </p>
        <Button variant="outline" onClick={() => refetch()} className="mt-4">
          <Loader2 className="h-4 w-4 mr-2" /> Обновить
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full gap-4 overflow-hidden">
      <div className="shrink-0">
        <SectionsHeader
          searchInput={searchInput}
          onSearchInputChange={setSearchInput}
          total={total}
          isLoading={isFetching}
          onRefresh={refetch}
          onCreate={openCreate}
          canManageSections={canManageSections}
          activeFiltersCount={totalActiveFilters}
          onResetFilters={resetAllFilters}
          onResetWidths={resetWidths}
          sectionTypeFilter={headerFilters.sectionType}
          onSectionTypeFilterChange={(v) => setFilter("sectionType", v)}
          organizationIdFilter={headerFilters.organizationId}
          onOrganizationIdFilterChange={(v) => setFilter("organizationId", v)}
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
              <SectionsTable
                items={sections}
                isFetching={isFetching}
                widths={widths}
                handleMouseDown={handleMouseDown}
                columnStates={columnStates}
                handleColumnChange={handleColumnChange}
                highlightedId={highlightedSectionId}
                onEdit={openEdit}
                onDelete={setDeleteSectionId}
                onCopy={openCopy}
                canManageSections={canManageSections}
                sortColumnId={sortColumnId}
                emptyState={emptyState}
              />
            </div>
            {/* ✅ overflow-hidden: скроллится только SectionsCards (max-h + overflow-y-auto внутри),
                иначе двойной скролл-контейнер (гайд п.6, п.31) */}
            <div className="block lg:hidden flex-1 min-h-0 overflow-hidden">
              {sections.length ? (
                <SectionsCards
                  items={sections}
                  onEdit={openEdit}
                  onDelete={setDeleteSectionId}
                  onCopy={openCopy}
                  highlightedId={highlightedSectionId}
                  isFetching={isFetching}
                  canManageSections={canManageSections}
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

      <EditSectionModal
        open={isModalOpen}
        onOpenChange={handleModalClose}
        initialData={editingSection}
        onSaved={handleSaved}
        readOnly={readOnly}
        readOnlyReason={readOnlyReason}
      />

      {/* ✅ Модалка копирования */}
      {isCopyOpen && copyingSection && (
        <EditSectionModal
          key={`copy-${copyingSection.id}`}
          open={isCopyOpen}
          onOpenChange={handleCopyModalClose}
          initialData={null}
          copyFromSection={copyingSection}
          onSaved={handleSaved}
          readOnly={false}
        />
      )}

      <AlertDialog
        open={!!deleteSectionId}
        onOpenChange={(open) => !open && setDeleteSectionId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить раздел?</AlertDialogTitle>
            {/* ✅ Полный текст (гайд п.18, п.30.3) */}
            <AlertDialogDescription>
              Раздел будет помечен как удалённый (мягкое удаление). Останется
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