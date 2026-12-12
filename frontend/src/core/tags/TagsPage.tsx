// frontend/src/core/tags/TagsPage.tsx
import { useCallback, useEffect, useMemo, useState } from "react";
import { useMediaQuery } from "usehooks-ts";
import { Loader2, Tags, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"; // ✅ Возвращаем Popover
import { useToast } from "@/components/ui/use-toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { EditUserModal } from "@/core/users/EditUserModal";
import type {
  TagWithUsersResponseSchema,
  TagUserResponseSchema,
  UserResponseSchema,
} from "@/api/generated/coolERP.schemas";
import {
  readUserUsersUserIdGet,
  useGetTagsWithUsersUsersTagsGet,
} from "@/api/generated/users/users";
import { DocumentHeader } from "@/lib/reusable/DocumentHeader";
import { FilterField } from "@/lib/reusable/FilterField";
import { DocumentTable, type DocumentTableColumn } from "@/lib/reusable/DocumentTable";
import type { ColumnDef, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import { Pagination } from "@/lib/reusable/Pagination";
import { TagsCards } from "./components/TagsCards";

export const TagsPage = () => {
  const isMobile = useMediaQuery("(max-width: 1023px)");
  const { toast } = useToast();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [jumpInput, setJumpInput] = useState("");

  const [editUser, setEditUser] = useState<UserResponseSchema | null>(null);
  const [isPreparingEditUser, setIsPreparingEditUser] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, isFetching, isError, refetch } =
    useGetTagsWithUsersUsersTagsGet({
      query: { queryKey: ["tags-with-users"] },
    });

  const allTags: TagWithUsersResponseSchema[] = data?.data ?? [];

  const filteredTags = useMemo(() => {
    if (!search) return allTags;
    const searchLower = search.toLowerCase();
    return allTags.filter(
      (t) =>
        t.tag.toLowerCase().includes(searchLower) ||
        t.users.some(
          (u) =>
            u.name.toLowerCase().includes(searchLower) ||
            (u.email ?? "").toLowerCase().includes(searchLower),
        ),
    );
  }, [allTags, search]);

  const total = filteredTags.length;

  const paginatedTags = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredTags.slice(start, start + pageSize).map((t) => ({
      ...t,
      id: t.tag,
    }));
  }, [filteredTags, page, pageSize]);

  type TagRow = TagWithUsersResponseSchema & { id: string };

  const handleResetFilters = () => {
    setSearchInput("");
    setSearch("");
    setPage(1);
  };

  const handleUserSaved = async () => {
    await refetch();
    toast({ title: "Пользователь обновлён" });
    setEditModalOpen(false);
    setEditUser(null);
  };

  const openEditUser = useCallback(
    async (tagUser: TagUserResponseSchema) => {
      setIsPreparingEditUser(true);
      setEditModalOpen(true);
      try {
        const response = await readUserUsersUserIdGet(tagUser.id);
        const fullUser = response.data;
        if (!fullUser) throw new Error("Пользователь не найден");
        setEditUser(fullUser);
      } catch (error: unknown) {
        const err = error as { response?: { data?: { detail?: string } } };
        toast({
          variant: "destructive",
          title: "Не удалось загрузить пользователя",
          description: err?.response?.data?.detail ?? "Проверьте права доступа",
        });
        setEditModalOpen(false);
      } finally {
        setIsPreparingEditUser(false);
      }
    },
    [toast],
  );

  const columnDefs: ColumnDef[] = [
    { id: "tag", label: "Тег", type: "string" },
    { id: "users", label: "Пользователи", type: "string" },
    { id: "count", label: "Кол-во", type: "string" },
  ];

  const widths = { tag: 250, users: 450, count: 80 };

  const columnStates: ColumnStates = {
    tag: { sort: null, filter: null },
    users: { sort: null, filter: null },
    count: { sort: null, filter: null },
  };

  const columns: DocumentTableColumn<TagRow>[] = [
    {
      id: "tag",
      className: "overflow-hidden",
      renderCell: (item) => (
        <Badge variant="outline" className="font-mono text-sm py-1 px-2">
          {item.tag}
        </Badge>
      ),
    },
    {
      id: "users",
      className: "overflow-hidden",
      renderCell: (item) => {
        if (item.users.length === 0) {
          return <span className="text-sm text-muted-foreground">Нет пользователей</span>;
        }
        const visible = item.users.slice(0, 3);
        const hiddenUsers = item.users.slice(3); // ✅ Оставшиеся пользователи

        return (
          <div className="flex flex-wrap gap-1.5 items-center">
            {visible.map((user) => (
              <button
                key={user.id}
                type="button"
                disabled={isPreparingEditUser}
                onClick={() => void openEditUser(user)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-sm bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-colors disabled:opacity-50"
                title={`${user.name} (${user.email})`}
              >
                {user.name}
              </button>
            ))}

            {/* ✅ Вернули Popover: теперь можно кликнуть и открыть список */}
            {hiddenUsers.length > 0 && (
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-sm bg-muted text-muted-foreground hover:bg-muted/80 transition-colors cursor-pointer"
                  >
                    +{hiddenUsers.length} ещё
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-64 p-1 max-h-60 overflow-y-auto" align="start">
                  <div className="flex flex-col gap-1">
                    {hiddenUsers.map((user) => (
                      <button
                        key={user.id}
                        type="button"
                        disabled={isPreparingEditUser}
                        onClick={() => void openEditUser(user)}
                        className="flex flex-col items-start w-full px-2 py-1.5 rounded-md text-sm hover:bg-muted transition-colors text-left disabled:opacity-50"
                      >
                        <span className="font-medium">{user.name}</span>
                        {user.email && (
                          <span className="text-xs text-muted-foreground">{user.email}</span>
                        )}
                      </button>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            )}
          </div>
        );
      },
    },
    {
      id: "count",
      className: "text-center w-20",
      renderCell: (item) => (
        <span className="text-sm text-muted-foreground tabular-nums">
          {item.users.length}
        </span>
      ),
    },
  ];

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex flex-col h-full gap-4 overflow-hidden p-4">
        <div className="shrink-0">
          <DocumentHeader
            icon={Tags}
            title="Теги доступа"
            total={total}
            isLoading={isFetching}
            onRefresh={refetch}
            onCreate={() => { }}
            createLabel=""
            hideCreate={true}
            hideWidths={true}
            activeFiltersCount={search ? 1 : 0}
            onResetFilters={handleResetFilters}
            isMobile={isMobile}
            filtersOpen={filtersOpen}
            onToggleFilters={() => setFiltersOpen((v) => !v)}
          >
            <FilterField
              icon={Search}
              hasValue={!!searchInput}
              onClear={handleResetFilters}
              widthClass="lg:w-[300px]"
            >
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Поиск по тегу или пользователю..."
                className="border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm text-muted-foreground w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors outline-none"
              />
            </FilterField>
          </DocumentHeader>
        </div>

        <div className="flex-1 min-h-0">
          {isLoading ? (
            <div className="flex justify-center items-center h-full">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : isError ? (
            <div className="flex justify-center items-center h-full text-destructive">
              Ошибка загрузки
            </div>
          ) : isMobile ? (
            <TagsCards
              items={paginatedTags}
              isFetching={isFetching}
              isLoading={isLoading}
              onEditUser={openEditUser}
              isPreparingEditUser={isPreparingEditUser}
            />
          ) : (
            <DocumentTable<TagRow>
              items={paginatedTags}
              columns={columns}
              columnDefs={columnDefs}
              widths={widths}
              columnStates={columnStates}
              handleMouseDown={() => { }}
              handleColumnChange={() => { }}
              highlightedId={null}
              isFetching={isFetching}
              isLoading={isLoading}
              minWidthClass="min-w-[800px]"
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
            onPageSizeChange={(val) => {
              setPageSize(Number(val));
              setPage(1);
            }}
            onJumpInputChange={setJumpInput}
          />
        </div>

        {editUser && (
          <EditUserModal
            key={editUser.id}
            open={editModalOpen}
            onOpenChange={(open) => {
              setEditModalOpen(open);
              if (!open) setEditUser(null);
            }}
            user={editUser}
            onUserUpdated={handleUserSaved}
          />
        )}
      </div>
    </TooltipProvider>
  );
};