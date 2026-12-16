// frontend/src/core/roles/AdminRolesPage.tsx
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, ListFilter, X, Trash2 } from "lucide-react";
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
import { useMediaQuery } from "@/components/hooks/useMediaQuery";
import { Pagination } from "@/lib/reusable/Pagination";
import { DocumentListSkeleton } from "@/lib/reusable/DocumentListSkeleton";
import { useTableFilters } from "@/lib/ui-preferences/useTableFilters";
import { useTablePreferences } from "@/lib/ui-preferences/useTablePreferences";
import type {
  ColumnState,
  ColumnStates,
} from "@/lib/reusable/ColumnHeaderMenu";

import {
  useGetRolesRolesGet,
  useDeleteRoleRolesRoleIdDelete,
} from "@/api/generated/roles/roles";
import type { RoleResponseSchema } from "@/api/generated/coolERP.schemas";

import { EditRoleModal } from "./EditRoleModal";
import { RolesHeader } from "./RolesHeader";
import { RolesTable } from "./components/RolesTable";
import { RolesCards } from "./components/RolesCards";
import { useResizableColumns } from "@/components/hooks/useResizableColumns";
import {
  COLUMNS,
  type ColumnId,
} from "./roles.constants";
import {
  ROLES_TABLE_DEFAULT_STATE,
  toStoredRoles,
  fromStoredRoles,
  locateRecord,
  type RolesTableViewState,
  type RolesQueryFilters,
} from "./roles.utils";

export function AdminRolesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const isMobile = useMediaQuery("(max-width: 1023px)");

  const {
    state: viewState,
    setState: setViewState,
    isRestored,
  } = useTablePreferences<RolesTableViewState>({
    tableKey: "roles",
    defaultState: ROLES_TABLE_DEFAULT_STATE,
    toStored: toStoredRoles,
    fromStored: fromStoredRoles,
  });

  const { search, page, pageSize } = viewState;
  const columnStates: ColumnStates<ColumnId> = viewState.columnStates;

  const [jumpInput, setJumpInput] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleResponseSchema | null>(
    null,
  );
  const [deleteRoleId, setDeleteRoleId] = useState<string | null>(null);

  const [highlightedRoleId, setHighlightedRoleId] = useState<string | null>(
    null,
  );
  const [copyingRole, setCopyingRole] = useState<RoleResponseSchema | null>(
    null,
  );
  const [isCopyOpen, setIsCopyOpen] = useState(false);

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
    defaultColumnStates: ROLES_TABLE_DEFAULT_STATE.columnStates,
    search,
    onSearchChange: (s) =>
      setViewState((prev) => ({ ...prev, search: s, page: 1 })),
    onColumnStatesChange: (states) =>
      setViewState((prev) => ({ ...prev, columnStates: states })),
    onPageReset: () => setPage(1),
    onResetAll: () => setViewState(ROLES_TABLE_DEFAULT_STATE),
    storageKey: "roles",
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

  const queryFilters: RolesQueryFilters = useMemo(
    () => ({
      search: search || undefined,
    }),
    [search],
  );

  const { data, isLoading, isFetching, isError, refetch } = useGetRolesRolesGet(
    { skip: (page - 1) * pageSize, limit: pageSize, ...queryFilters },
    { query: { enabled: isRestored } },
  );

  const deleteMutation = useDeleteRoleRolesRoleIdDelete();
  const roles = data?.data?.items ?? [];
  const total = data?.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    if (!isRestored || data === undefined) return;
    if (page > totalPages) setPage(totalPages);
  }, [isRestored, data, page, totalPages, setPage]);

  useEffect(() => {
    if (highlightedRoleId) {
      const timer = setTimeout(() => setHighlightedRoleId(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [highlightedRoleId]);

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

  const handleEdit = useCallback((role: RoleResponseSchema) => {
    setEditingRole(role);
    setEditModalOpen(true);
  }, []);

  const handleCreate = useCallback(() => {
    setEditingRole(null);
    setIsCreateOpen(true);
  }, []);

  const openCopy = useCallback((role: RoleResponseSchema) => {
    setCopyingRole(role);
    setIsCopyOpen(true);
  }, []);

  const handleCopyModalOpenChange = useCallback((open: boolean) => {
    setIsCopyOpen(open);
    if (!open) setCopyingRole(null);
  }, []);

  const handleModalOpenChange = useCallback((open: boolean) => {
    setEditModalOpen(open);
    if (!open) setEditingRole(null);
  }, []);

  // ✅ handleSaved(id, name?) — единое имя, полные тексты (гайд п.14)
  const handleSaved = useCallback(
    async (newId: string, newName?: string) => {
      await queryClient.invalidateQueries({ queryKey: ["roles"] });
      const result = await refetch();
      const currentItems = result.data?.data?.items ?? [];

      if (currentItems.some((i) => i.id === newId)) {
        setHighlightedRoleId(newId);
        toast({
          title: "Сохранено",
          description: newName
            ? `Роль «${newName}» обновлена`
            : undefined,
        });
        return;
      }

      try {
        const location = await locateRecord(newId, queryFilters, pageSize);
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
          description: `Запись «${newName ?? "—"}» теперь на странице ${location.page} (позиция ${location.position})`,
          action: (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPage(location.page);
                setHighlightedRoleId(newId);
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
    if (!deleteRoleId) return;
    try {
      await deleteMutation.mutateAsync({ roleId: deleteRoleId });
      await queryClient.invalidateQueries({ queryKey: ["roles"] });
      await refetch();
      toast({ title: "Удалено", description: "Роль успешно удалена" });
    } catch (error: unknown) {
      const err = error as {
        response?: { status?: number; data?: { detail?: string } };
      };
      const status = err?.response?.status;
      toast({
        variant: "destructive",
        title: "Ошибка удаления",
        description:
          status === 409
            ? err?.response?.data?.detail ||
            "Роль назначена. Сначала снимите все назначения."
            : status === 423
              ? "Роль заблокирована другим пользователем и не может быть удалена"
              : err?.response?.data?.detail || "Не удалось удалить роль",
      });
    } finally {
      // ✅ Диалог закрывается и при ошибке (гайд п.30.4)
      setDeleteRoleId(null);
    }
  }, [deleteRoleId, deleteMutation, queryClient, refetch, toast]);

  // ✅ COLUMNS as const → TId = TableColumnId (включая "actions")
  const { widths, handleMouseDown, resetWidths } = useResizableColumns(
    COLUMNS,
    "roles-table-widths",
  );

  // ✅ Empty-state — вынесен в переменную, чтобы переиспользовать в RolesTable.emptyState
  //    и в мобильной ветке (RolesCards не имеет emptyState)
  const emptyState = (
    <div className="flex flex-col items-center justify-center text-muted-foreground py-12 text-center px-4">
      <ListFilter className="h-12 w-12 mb-4 opacity-20" />
      <p className="text-lg font-medium">
        {totalActiveFilters > 0 || search
          ? "По вашему запросу ничего не найдено"
          : "Ролей пока нет"}
      </p>
      <p className="text-sm mb-4">
        {totalActiveFilters > 0 || search
          ? "Попробуйте изменить параметры поиска или фильтры"
          : "Как только появятся роли, они отобразятся здесь"}
      </p>
      {(totalActiveFilters > 0 || search) && (
        <Button variant="outline" onClick={resetAllFilters}>
          <X className="h-4 w-4 mr-2" /> Сбросить фильтры
        </Button>
      )}
    </div>
  );

  if (isError) {
    return <div className="p-4 text-destructive">Ошибка загрузки данных</div>;
  }

  return (
    <div className="flex flex-col h-full gap-4 overflow-hidden">
      <div className="shrink-0">
        <RolesHeader
          searchInput={searchInput}
          onSearchInputChange={setSearchInput}
          total={total}
          isLoading={isFetching}
          onRefresh={refetch}
          onCreate={handleCreate}
          onResetWidths={resetWidths}
          activeFiltersCount={totalActiveFilters}
          onResetFilters={resetAllFilters}
          isMobile={isMobile}
          filtersOpen={filtersOpen}
          onToggleFilters={() => setFiltersOpen((v) => !v)}
        />
      </div>

      <div className="flex-1 min-h-0 overflow-hidden">
        {!isRestored || isLoading ? (
          <DocumentListSkeleton rows={5} />
        ) : (
          <>
            <div className="hidden lg:block w-full h-full">
              <RolesTable
                items={roles}
                isFetching={isFetching}
                widths={widths}
                handleMouseDown={handleMouseDown}
                columnStates={columnStates}
                handleColumnChange={handleColumnChange}
                highlightedId={highlightedRoleId}
                onEdit={handleEdit}
                onCopy={openCopy}
                onDelete={setDeleteRoleId}
                emptyState={emptyState}
              />
            </div>
            {/* ✅ overflow-hidden: скроллится только RolesCards (max-h + overflow-y-auto внутри),
                иначе двойной скролл-контейнер (гайд п.6, п.31) */}
            <div className="block lg:hidden flex-1 min-h-0 overflow-hidden">
              {roles.length ? (
                <RolesCards
                  items={roles}
                  isFetching={isFetching}
                  highlightedId={highlightedRoleId}
                  onEdit={handleEdit}
                  onCopy={openCopy}
                  onDelete={setDeleteRoleId}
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

      {isCreateOpen && (
        <EditRoleModal
          open={isCreateOpen}
          onOpenChange={setIsCreateOpen}
          role={null}
          onSaved={handleSaved}
        />
      )}
      {editingRole && (
        <EditRoleModal
          key={editingRole.id}
          open={editModalOpen}
          onOpenChange={handleModalOpenChange}
          role={editingRole}
          onSaved={handleSaved}
        />
      )}
      {isCopyOpen && copyingRole && (
        <EditRoleModal
          key={`copy-${copyingRole.id}`}
          open={isCopyOpen}
          onOpenChange={handleCopyModalOpenChange}
          role={null}
          copyFromRole={copyingRole}
          onSaved={handleSaved}
        />
      )}

      <AlertDialog
        open={!!deleteRoleId}
        onOpenChange={(open) => !open && setDeleteRoleId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить роль?</AlertDialogTitle>
            {/* ✅ Полный текст (гайд п.18, п.30.3) */}
            <AlertDialogDescription>
              Роль будет помечена как удалённая (мягкое удаление). Останется
              в БД для аудита, но перестанет отображаться в списках.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteMutation.isPending}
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