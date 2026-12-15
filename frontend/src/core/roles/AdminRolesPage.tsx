// frontend/src/core/roles/AdminRolesPage.tsx
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, ListFilter, X } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useMediaQuery } from "usehooks-ts";
import { Pagination } from "@/lib/reusable/Pagination";
import { DocumentListSkeleton } from "@/lib/reusable/DocumentListSkeleton";
import { useTableFilters } from "@/lib/ui-preferences/useTableFilters";
import { useTablePreferences } from "@/lib/ui-preferences/useTablePreferences";
import type { ColumnState } from "@/lib/reusable/ColumnHeaderMenu";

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
import { COLUMNS } from "./roles.constants";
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

  const { state: viewState, setState: setViewState, isRestored } =
    useTablePreferences<RolesTableViewState>({
      tableKey: "roles",
      defaultState: ROLES_TABLE_DEFAULT_STATE,
      toStored: toStoredRoles,
      fromStored: fromStoredRoles,
    });

  const { search, page, pageSize, columnStates } = viewState;

  const [jumpInput, setJumpInput] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleResponseSchema | null>(null);
  const [deleteRoleId, setDeleteRoleId] = useState<string | null>(null);

  const [highlightedRoleId, setHighlightedRoleId] = useState<string | null>(null);
  const [copyingRole, setCopyingRole] = useState<RoleResponseSchema | null>(null);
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
    onSearchChange: (s) => setViewState((prev) => ({ ...prev, search: s, page: 1 })),
    onColumnStatesChange: (states) => setViewState((prev) => ({ ...prev, columnStates: states })),
    onPageReset: () => setPage(1),
    onResetAll: () => setViewState(ROLES_TABLE_DEFAULT_STATE),
    storageKey: "roles",
  });

  // ✅ queryFilters — единый объект для API и locateRecord (гайд п.10).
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

  // ✅ Сброс page > totalPages (гайд п.15).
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

  const handleColumnChange = useCallback((columnId: string, patch: Partial<ColumnState>) => {
    setViewState((prev) => ({
      ...prev,
      columnStates: {
        ...prev.columnStates,
        [columnId]: { ...prev.columnStates[columnId], ...patch },
      },
    }));
  }, [setViewState]);

  // --- Обработчики ---

  const handleEdit = (role: RoleResponseSchema) => {
    setEditingRole(role);
    setEditModalOpen(true);
  };

  const handleCreate = () => {
    setEditingRole(null);
    setIsCreateOpen(true);
  };

  // ✅ Единое имя openCopy (гайд п.17, антипример — handleCopy).
  const openCopy = (role: RoleResponseSchema) => {
    setCopyingRole(role);
    setIsCopyOpen(true);
  };

  const handleCopyModalOpenChange = (open: boolean) => {
    setIsCopyOpen(open);
    if (!open) setCopyingRole(null);
  };

  const handleModalOpenChange = (open: boolean) => {
    setEditModalOpen(open);
    if (!open) setEditingRole(null);
  };

  // ✅ Единое имя handleSaved, locateRecord (гайд п.14).
  const handleSaved = useCallback(
    async (newId: string, newName: string) => {
      await queryClient.invalidateQueries({ queryKey: ["roles"] });
      const result = await refetch();
      const currentItems = result.data?.data?.items ?? [];

      if (currentItems.some((i) => i.id === newId)) {
        setHighlightedRoleId(newId);
        toast({
          title: "Сохранено",
          description: `Роль «${newName}» обновлена`,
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
          description: `Запись «${newName}» теперь на странице ${location.page} (позиция ${location.position})`,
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
          description: err?.response?.data?.detail || "Не удалось определить страницу записи",
        });
      }
    },
    [queryClient, refetch, queryFilters, pageSize, setPage, toast, totalActiveFilters, search],
  );

  // ✅ mutateAsync + try/catch, полный текст 423 (гайд п.18).
  const handleDelete = async () => {
    if (!deleteRoleId) return;
    try {
      await deleteMutation.mutateAsync({ roleId: deleteRoleId });
      await queryClient.invalidateQueries({ queryKey: ["roles"] });
      await refetch();
      setDeleteRoleId(null);
      toast({ title: "Удалено", description: "Роль успешно удалена" });
    } catch (error: unknown) {
      const err = error as { response?: { status?: number; data?: { detail?: string } } };
      const status = err?.response?.status;
      toast({
        variant: "destructive",
        title: "Ошибка удаления",
        description:
          status === 409
            ? err?.response?.data?.detail || "Роль назначена. Сначала снимите все назначения."
            : status === 423
              ? "Роль заблокирована другим пользователем и не может быть удалена"
              : err?.response?.data?.detail || "Не удалось удалить роль",
      });
    }
  };

  const { widths, handleMouseDown, resetWidths } = useResizableColumns(COLUMNS, "roles-table-widths");

  if (isError) {
    return <div className="p-4 text-destructive">Ошибка загрузки данных</div>;
  }

  return (
    <div className="flex flex-col h-full gap-4 overflow-hidden p-4">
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

      <div className="flex-1 min-h-0">
        {/* ✅ DocumentListSkeleton вместо Loader2 (гайд п.3) */}
        {!isRestored || isLoading ? (
          <DocumentListSkeleton rows={5} />
        ) : roles.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-muted-foreground py-12 text-center px-4 h-full">
            <ListFilter className="h-12 w-12 mb-4 opacity-20" />
            <p className="text-lg font-medium">
              {totalActiveFilters > 0 || search
                ? "По вашему запросу ничего не найдено"
                : "Ролей пока нет"}
            </p>
            {(totalActiveFilters > 0 || search) && (
              <Button variant="outline" onClick={resetAllFilters}>
                <X className="h-4 w-4 mr-2" /> Сбросить фильтры
              </Button>
            )}
          </div>
        ) : isMobile ? (
          <RolesCards
            items={roles}
            isFetching={isFetching}
            isLoading={isLoading}
            highlightedId={highlightedRoleId}
            onEdit={handleEdit}
            onCopy={openCopy}
            onDelete={setDeleteRoleId}
          />
        ) : (
          <RolesTable
            items={roles}
            isFetching={isFetching}
            isLoading={isLoading}
            widths={widths}
            handleMouseDown={handleMouseDown}
            columnStates={columnStates}
            handleColumnChange={handleColumnChange}
            highlightedId={highlightedRoleId}
            onEdit={handleEdit}
            onCopy={openCopy}
            onDelete={setDeleteRoleId}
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
          onPageSizeChange={(val) => setViewState((prev) => ({ ...prev, pageSize: Number(val), page: 1 }))}
          onJumpInputChange={setJumpInput}
        />
      </div>

      {isCreateOpen && (
        <EditRoleModal open={isCreateOpen} onOpenChange={setIsCreateOpen} role={null} onRoleSaved={handleSaved} />
      )}
      {editingRole && (
        <EditRoleModal key={editingRole.id} open={editModalOpen} onOpenChange={handleModalOpenChange} role={editingRole} onRoleSaved={handleSaved} />
      )}
      {isCopyOpen && copyingRole && (
        <EditRoleModal key={`copy-${copyingRole.id}`} open={isCopyOpen} onOpenChange={handleCopyModalOpenChange} role={null} copyFromRole={copyingRole} onRoleSaved={handleSaved} />
      )}

      <AlertDialog open={!!deleteRoleId} onOpenChange={(open) => !open && setDeleteRoleId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить роль?</AlertDialogTitle>
            <AlertDialogDescription>
              Это действие нельзя отменить. Все пользователи, которым назначена эта роль, потеряют к ней доступ.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending && <Loader2 className="animate-spin mr-2 h-4 w-4" />}
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}