// frontend/src/core/tags/TagsPage.tsx
import { useCallback, useEffect, useMemo, useState } from "react";
import { useMediaQuery } from "@/components/hooks/useMediaQuery";
import { Tags, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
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
import {
  DocumentTable,
  type DocumentTableColumn,
} from "@/lib/reusable/DocumentTable";
import type { ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import { Pagination } from "@/lib/reusable/Pagination";
import { DocumentListSkeleton } from "@/lib/reusable/DocumentListSkeleton";
import { TagsCards } from "./components/TagsCards";
import {
  COLUMNS,
  buildInitialColumnStates,
  type ColumnId,
  type TableColumnId,
} from "./tags.constants";

// ✅ Эталон классов для Input внутри FilterField (гайд п.4)
const FILTER_INPUT_CLASS =
  "border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm text-muted-foreground w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors outline-none";

type TagRow = TagWithUsersResponseSchema & { id: string };

const VISIBLE_USERS_COUNT = 3;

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

  const paginatedTags = useMemo<TagRow[]>(() => {
    const start = (page - 1) * pageSize;
    return filteredTags.slice(start, start + pageSize).map((t) => ({
      ...t,
      id: t.tag,
    }));
  }, [filteredTags, page, pageSize]);

  const handleResetFilters = () => {
    setSearchInput("");
    setSearch("");
    setPage(1);
  };

  // ✅ handleSaved(id, name?) — единое имя (гайд п.14)
  const handleSaved = useCallback(
    async (_id: string, name?: string) => {
      await refetch();
      toast({
        title: "Сохранено",
        description: name ? `Пользователь «${name}» обновлён` : undefined,
      });
      setEditModalOpen(false);
      setEditUser(null);
    },
    [refetch, toast],
  );

  // ✅ openEdit(item) — единое имя (гайд п.17)
  const openEdit = useCallback(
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
          description:
            err?.response?.data?.detail ?? "Проверьте права доступа",
        });
        setEditModalOpen(false);
      } finally {
        setIsPreparingEditUser(false);
      }
    },
    [toast],
  );

  // ✅ widths — Record<TableColumnId, number> (включая "actions" из COLUMNS — 0)
  const widths: Record<TableColumnId, number> = useMemo(
    () =>
      COLUMNS.reduce(
        (acc, col) => ({ ...acc, [col.id]: col.initialWidth }),
        {} as Record<TableColumnId, number>,
      ),
    [],
  );

  // ✅ columnStates — buildInitialColumnStates() (гайд п.9)
  const columnStates: ColumnStates<ColumnId> = useMemo(
    () => buildInitialColumnStates(),
    [],
  );

  // ✅ columns — производный от SORT_FILTER_COLUMNS + RENDER_BY_ID + COLUMN_CLASSNAMES
  const columns: DocumentTableColumn<TagRow, ColumnId>[] = useMemo(
    () => [
      {
        id: "tag",
        label: "Тег",
        type: "string",
        className: "overflow-hidden",
        renderCell: (item) => (
          <Badge variant="outline" className="font-mono text-sm py-1 px-2">
            {item.tag}
          </Badge>
        ),
      },
      {
        id: "users",
        label: "Пользователи",
        type: "string",
        className: "overflow-hidden",
        renderCell: (item) => {
          if (item.users.length === 0) {
            return (
              <span className="text-sm text-muted-foreground">
                Нет пользователей
              </span>
            );
          }
          const visible = item.users.slice(0, VISIBLE_USERS_COUNT);
          const hiddenUsers = item.users.slice(VISIBLE_USERS_COUNT);

          return (
            <div className="flex flex-wrap gap-1.5 items-center">
              {visible.map((user) => (
                <button
                  key={user.id}
                  type="button"
                  disabled={isPreparingEditUser}
                  onClick={() => void openEdit(user)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-sm bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-colors disabled:opacity-50"
                  title={`${user.name} (${user.email})`}
                >
                  {user.name}
                </button>
              ))}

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
                  <PopoverContent
                    className="w-64 p-1 max-h-60 overflow-y-auto"
                    align="start"
                  >
                    <div className="flex flex-col gap-1">
                      {hiddenUsers.map((user) => (
                        <button
                          key={user.id}
                          type="button"
                          disabled={isPreparingEditUser}
                          onClick={() => void openEdit(user)}
                          className="flex flex-col items-start w-full px-2 py-1.5 rounded-md text-sm hover:bg-muted transition-colors text-left disabled:opacity-50"
                        >
                          <span className="font-medium">{user.name}</span>
                          {user.email && (
                            <span className="text-xs text-muted-foreground">
                              {user.email}
                            </span>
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
        label: "Кол-во",
        type: "string",
        className: "text-center w-20",
        renderCell: (item) => (
          <span className="text-sm text-muted-foreground tabular-nums">
            {item.users.length}
          </span>
        ),
      },
    ],
    [isPreparingEditUser, openEdit],
  );

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex flex-col h-full gap-4 overflow-hidden">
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
                className={FILTER_INPUT_CLASS}
              />
            </FilterField>
          </DocumentHeader>
        </div>

        <div className="flex-1 min-h-0 overflow-hidden">
          {isLoading ? (
            <DocumentListSkeleton rows={5} />
          ) : isError ? (
            <div className="flex justify-center items-center h-full text-destructive">
              Ошибка загрузки
            </div>
          ) : isMobile ? (
            <TagsCards
              items={paginatedTags}
              isFetching={isFetching}
              onEditUser={openEdit}
              isPreparingEditUser={isPreparingEditUser}
            />
          ) : (
            <DocumentTable<TagRow, ColumnId>
              items={paginatedTags}
              columns={columns}
              widths={widths}
              handleMouseDown={() => { }}
              columnStates={columnStates}
              handleColumnChange={() => { }}
              highlightedId={null}
              isFetching={isFetching}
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
            onUserUpdated={handleSaved}
          />
        )}
      </div>
    </TooltipProvider>
  );
};
