// frontend/src/core/users/AdminUsersPage.tsx

import { useState, useEffect, useMemo, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useMediaQuery } from "usehooks-ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/use-toast";
import { Search, Users, X, Loader2, Trash2, Landmark, ListFilter, UserCog } from "lucide-react"; // ✅ Shield
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"; // ✅ Select
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Pagination } from "@/lib/reusable/Pagination";
import { DocumentHeader } from "@/lib/reusable/DocumentHeader";
import { FilterField } from "@/lib/reusable/FilterField";
import { ReferenceSelect, type ReferenceItem } from "@/lib/reusable/ReferenceSelect";
import { DocumentListSkeleton } from "@/lib/reusable/DocumentListSkeleton";
import { useTableFilters } from "@/lib/ui-preferences/useTableFilters";
import { useTablePreferences } from "@/lib/ui-preferences/useTablePreferences";
import { useResizableColumns } from "@/components/hooks/useResizableColumns";
import type { ColumnState, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import { SortOrder } from "@/api/generated/coolERP.schemas";

import {
  useReadUsersUsersGet,
  useDeleteUserUsersUserIdDelete,
} from "@/api/generated/users/users";
import { useGetCurrentUserAuthUserGet } from "@/api/generated/authentication/authentication";
import { readTenantsTenantsGet } from "@/api/generated/tenants/tenants";
import type { UserResponseSchema } from "@/api/generated/coolERP.schemas";
import { EditUserModal } from "./EditUserModal";
import { CreateUserModal } from "./CreateUserModal";
import { UsersTable } from "./components/UsersTable";
import { UsersCards } from "./components/UsersCards";
import { COLUMNS, ROLE_OPTIONS } from "./users.constants"; // ✅ ROLE_OPTIONS
import {
  type UsersTableViewState,
  type UsersQueryFilters,
  USERS_TABLE_DEFAULT_STATE,
  toStoredUsers,
  fromStoredUsers,
  locateRecord,
} from "./users.utils";

export const AdminUsersPage = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const isMobile = useMediaQuery("(max-width: 1023px)");

  const {
    state: viewState,
    setState: setViewState,
    isRestored,
  } = useTablePreferences<UsersTableViewState>({
    tableKey: "users",
    defaultState: USERS_TABLE_DEFAULT_STATE,
    toStored: toStoredUsers,
    fromStored: fromStoredUsers,
  });

  const columnStates: ColumnStates = viewState.columnStates;
  const page = viewState.page;
  const limit = viewState.pageSize;
  const search = viewState.search;

  const [jumpInput, setJumpInput] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [deleteUserId, setDeleteUserId] = useState<string | null>(null);
  const [editUser, setEditUser] = useState<UserResponseSchema | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [highlightedUserId, setHighlightedUserId] = useState<string | null>(null);

  const [copyFromUser, setCopyFromUser] = useState<UserResponseSchema | null>(null);
  const [isCopyOpen, setIsCopyOpen] = useState(false);

  const { data: currentUserData } = useGetCurrentUserAuthUserGet();
  const isSuperadmin = currentUserData?.data?.is_superadmin === true;
  const currentTenantId = currentUserData?.data?.tenant_id || "";

  const [tenants, setTenants] = useState<ReferenceItem[]>([]);

  const { widths, handleMouseDown, resetWidths } = useResizableColumns(COLUMNS, "users-table-widths");

  const setColumnStates = useCallback(
    (action: ColumnStates | ((prev: ColumnStates) => ColumnStates)) => {
      setViewState((prev) => ({
        ...prev,
        columnStates: typeof action === "function" ? action(prev.columnStates) : action,
      }));
    },
    [setViewState],
  );

  const setPage = useCallback(
    (next: number) => setViewState((prev) => ({ ...prev, page: next })),
    [setViewState],
  );

  const {
    searchInput, setSearchInput, headerFilters, setFilter, resetAllFilters, totalActiveFilters,
  } = useTableFilters({
    columnStates,
    defaultColumnStates: USERS_TABLE_DEFAULT_STATE.columnStates,
    search,
    onSearchChange: (s) => setViewState((prev) => ({ ...prev, search: s })),
    onColumnStatesChange: (states) => setViewState((prev) => ({ ...prev, columnStates: states })),
    onPageReset: () => setPage(1),
    onResetAll: () => setViewState(USERS_TABLE_DEFAULT_STATE),
    storageKey: "users",
  });

  const handleColumnChange = useCallback(
    (columnId: string, patch: Partial<ColumnState>) => {
      setColumnStates((prev: ColumnStates) => {
        const next: ColumnStates = {
          ...prev,
          [columnId]: { ...prev[columnId], ...patch },
        };
        if (patch.sort !== undefined && patch.sort !== null) {
          for (const key of Object.keys(next)) {
            if (key !== columnId) next[key] = { ...next[key], sort: null };
          }
        }
        return next;
      });
      setPage(1);
    },
    [setColumnStates, setPage]
  );

  useEffect(() => {
    if (isSuperadmin) {
      readTenantsTenantsGet({ limit: 1000, skip: 0 }).then((response) => {
        const items: ReferenceItem[] = (response?.data?.items ?? []).map((t) => ({
          id: t.id, name: t.name,
        }));
        setTenants(items);
      });
    }
  }, [isSuperadmin]);

  const selectedTenantId = headerFilters.tenantId || "";
  const roleFilter = headerFilters.roleFilter || ""; // ✅
  const selectedTenantName = useMemo<string>(() => {
    if (!selectedTenantId) return "";
    return tenants.find((t) => t.id === selectedTenantId)?.name ?? "";
  }, [selectedTenantId, tenants]);

  const effectiveTenantId: string | undefined = isSuperadmin
    ? selectedTenantId || undefined
    : currentTenantId;

  const skip = (page - 1) * limit;

  const sortColumnId = useMemo(
    () => Object.keys(columnStates).find((id) => columnStates[id].sort !== null) ?? null,
    [columnStates],
  );
  const sortDirection = sortColumnId ? columnStates[sortColumnId].sort : null;

  const queryFilters: UsersQueryFilters = useMemo(
    () => ({
      tenant_id: effectiveTenantId,
      search: search || undefined,
      sort_by: sortColumnId || undefined,
      sort_order: sortColumnId
        ? sortDirection === "desc"
          ? SortOrder.desc
          : SortOrder.asc
        : undefined,
      filter_role: roleFilter || undefined, // ✅
    }),
    [effectiveTenantId, search, sortColumnId, sortDirection, roleFilter],
  );

  const { data, isLoading, isError, isFetching, refetch } = useReadUsersUsersGet(
    { ...queryFilters, skip, limit },
    { query: { enabled: isRestored } }
  );

  const deleteUserMutation = useDeleteUserUsersUserIdDelete();

  useEffect(() => {
    if (highlightedUserId) {
      const timer = setTimeout(() => setHighlightedUserId(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [highlightedUserId]);

  // ✅ Единый handleSaved (гайд п.14)
  const handleSaved = useCallback(
    async (id: string, name?: string) => {
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      const refreshed = await refetch();
      const currentItems = refreshed.data?.data?.items ?? [];

      if (currentItems.some((u) => u.id === id)) {
        setHighlightedUserId(id);
        toast({ title: "Сохранено" });
        return;
      }

      try {
        const location = await locateRecord(id, queryFilters, limit);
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

        toast({
          title: "Сохранено",
          description: `Запись «${name ?? ""}» теперь на странице ${location.page} (позиция ${location.position}).`,
          action: (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPage(location.page);
                setHighlightedUserId(id);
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
            err?.response?.data?.detail || "Не удалось определить страницу записи",
        });
      }
    },
    [
      queryClient,
      refetch,
      queryFilters,
      limit,
      setPage,
      toast,
      totalActiveFilters,
      search,
    ],
  );

  const handleDelete = async (userId: string) => {
    deleteUserMutation.mutate(
      { userId },
      {
        onSuccess: async () => {
          toast({
            title: "Пользователь удален",
            description: "Запись успешно удалена из базы данных",
          });
          await refetch();
          setDeleteUserId(null);
        },
        onError: (error: unknown) => {
          const err = error as {
            response?: { status?: number; data?: { detail?: string } };
          };
          toast({
            variant: "destructive",
            title: "Ошибка удаления",
            description:
              err?.response?.status === 423
                ? "Пользователь заблокирован другим пользователем и не может быть удалён"
                : err?.response?.data?.detail || "Не удалось удалить пользователя",
          });
        },
      },
    );
  };

  const handleEdit = (user: UserResponseSchema) => {
    setEditUser(user);
    setEditModalOpen(true);
  };

  const handleCopy = (user: UserResponseSchema) => {
    setCopyFromUser(user);
    setIsCopyOpen(true);
  };

  const handleCopyModalClose = (open: boolean) => {
    setIsCopyOpen(open);
    if (!open) setCopyFromUser(null);
  };

  const users = data?.data?.items || [];
  const total = data?.data?.total || 0;

  return (
    <div className="flex flex-col h-full gap-4 overflow-hidden">
      <div className="shrink-0">
        <DocumentHeader
          icon={Users}
          title="Пользователи"
          total={total}
          isLoading={isFetching}
          onRefresh={refetch}
          onCreate={() => setCreateModalOpen(true)}
          createLabel="Создать пользователя"
          activeFiltersCount={totalActiveFilters}
          onResetFilters={() => {
            resetAllFilters();
            setFilter("tenantId", undefined);
            setFilter("roleFilter", undefined); // ✅ сброс роли
            setPage(1);
          }}
          onResetWidths={resetWidths}
          isMobile={isMobile}
          filtersOpen={filtersOpen}
          onToggleFilters={() => setFiltersOpen((v) => !v)}
        >
          <FilterField icon={Search} hasValue={!!searchInput} onClear={() => setSearchInput("")}>
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Поиск по имени или email..."
              className="border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 h-auto p-0 bg-transparent text-sm text-muted-foreground w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors outline-none"
            />
          </FilterField>

          {isSuperadmin && (
            <FilterField
              icon={Landmark}
              hasValue={!!selectedTenantId}
              onClear={() => {
                setFilter("tenantId", undefined);
                setPage(1);
              }}
              widthClass="lg:w-[280px]"
            >
              <ReferenceSelect
                fetchFn={async (params) => {
                  const response = await readTenantsTenantsGet({
                    skip: params.skip, limit: params.limit, search: params.search,
                  });
                  const items: ReferenceItem[] = (response?.data?.items ?? []).map((t) => ({
                    id: t.id, name: t.name,
                  }));
                  return { items, total: response?.data?.total ?? 0 };
                }}
                queryKey={["tenants-for-user-filter"]}
                value={selectedTenantId}
                onValueChange={(value) => {
                  setFilter("tenantId", value || undefined);
                  setPage(1);
                }}
                placeholder="Все организации"
                selectedLabel={selectedTenantName || undefined}
                heading="Выберите организацию"
                triggerClassName="border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors"
              />
            </FilterField>
          )}

          {/* ✅ Фильтр по роли */}
          <FilterField
            icon={UserCog}
            hasValue={!!roleFilter}
            onClear={() => {
              setFilter("roleFilter", undefined);
              setPage(1);
            }}
            widthClass="lg:w-[220px]"
          >
            <Select
              value={roleFilter || "all"}
              onValueChange={(val) => {
                setFilter("roleFilter", val === "all" ? undefined : val);
                setPage(1);
              }}
            >
              <SelectTrigger className="border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm w-full text-muted-foreground hover:text-foreground group-hover:text-foreground group-focus-within:text-foreground transition-colors [&>span]:truncate">
                <SelectValue placeholder="Все роли" />
              </SelectTrigger>
              {/* ✅ Убрали жесткую ширину, чтобы список не прыгал */}
              <SelectContent>
                {ROLE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
        </DocumentHeader>
      </div>

      <div className="flex-1 min-h-0">
        {isLoading ? (
          <DocumentListSkeleton rows={5} />
        ) : isError || !data ? (
          <div className="flex flex-col items-center justify-center text-destructive py-12 text-center px-4 h-full">
            Не удалось загрузить список пользователей
          </div>
        ) : users.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-muted-foreground py-12 text-center px-4 h-full">
            <ListFilter className="h-12 w-12 mb-4 opacity-20" />
            <p className="text-lg font-medium">
              {totalActiveFilters > 0 || searchInput
                ? "По вашему запросу ничего не найдено"
                : "Пользователей пока нет"}
            </p>
            <p className="text-sm mb-4">
              {totalActiveFilters > 0 || searchInput
                ? "Попробуйте изменить параметры поиска или фильтры"
                : "Как только появятся пользователи, они отобразятся здесь"}
            </p>
            {(totalActiveFilters > 0 || searchInput) && (
              <Button variant="outline" onClick={resetAllFilters}>
                <X className="h-4 w-4 mr-2" /> Сбросить фильтры
              </Button>
            )}
          </div>
        ) : (
          <>
            <div className="hidden lg:block w-full h-full">
              <UsersTable
                items={users}
                isFetching={isFetching}
                isLoading={isLoading}
                highlightedId={highlightedUserId}
                onEdit={handleEdit}
                onCopy={handleCopy}
                onDeleteRequest={(userId) => setDeleteUserId(userId)}
                widths={widths}
                handleMouseDown={handleMouseDown}
                columnStates={columnStates}
                handleColumnChange={handleColumnChange}
              />
            </div>
            <div className="block lg:hidden flex-1 min-h-0 overflow-y-auto h-full">
              <UsersCards
                items={users}
                isFetching={isFetching}
                isLoading={isLoading}
                highlightedId={highlightedUserId}
                onEdit={handleEdit}
                onCopy={handleCopy}
                onDeleteRequest={(userId) => setDeleteUserId(userId)}
              />
            </div>
          </>
        )}
      </div>

      <div className="shrink-0">
        <Pagination
          page={page}
          pageSize={limit}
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

      {editUser && (
        <EditUserModal
          key={editUser.id}
          open={editModalOpen}
          onOpenChange={setEditModalOpen}
          user={editUser}
          onUserUpdated={handleSaved}
        />
      )}

      <CreateUserModal
        open={createModalOpen}
        onOpenChange={setCreateModalOpen}
        onUserCreated={handleSaved}
      />

      {isCopyOpen && copyFromUser && (
        <CreateUserModal
          key={`copy-${copyFromUser.id}`}
          open={isCopyOpen}
          onOpenChange={handleCopyModalClose}
          onUserCreated={handleSaved}
          copyFromUser={copyFromUser}
        />
      )}

      <AlertDialog open={!!deleteUserId} onOpenChange={(open) => !open && setDeleteUserId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить пользователя?</AlertDialogTitle>
            <AlertDialogDescription>
              Пользователь будет удалён из системы. Это действие нельзя отменить.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteUserId && handleDelete(deleteUserId)}
              disabled={deleteUserMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteUserMutation.isPending ? (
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