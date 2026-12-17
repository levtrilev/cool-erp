// frontend/src/core/notes/NotesPage.tsx
import {
    useState,
    useEffect,
    useCallback,
    useMemo,
} from "react";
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
import { Pagination } from "@/lib/reusable/DocumentTable/Pagination";
import { useReleaseLockOnUnload } from "@/lib/document-form/useReleaseLockOnUnload";
import { useDocumentModal } from "@/lib/document-form/useDocumentModal";
import { useTableFilters } from "@/lib/ui-preferences/useTableFilters";
import { DocumentListSkeleton } from "@/lib/reusable/DocumentTable/DocumentListSkeleton";
import { ListFilter, X, Loader2, Trash2 } from "lucide-react";
import { useMediaQuery } from "@/components/hooks/useMediaQuery";
import { startOfDay, endOfDay } from "date-fns";
import {
    useGetNotesNotesGet,
    useDeleteNoteNotesNoteIdDelete,
    useAcquireNoteLockNotesNoteIdLockPost,
    useReleaseNoteLockNotesNoteIdLockDelete,
    getNotePositionNotesNoteIdPositionGet,
} from "@/api/generated/notes/notes";
import {
    NoteResponseSchema,
    SortOrder,
} from "@/api/generated/coolERP.schemas";
import type {
    ColumnState,
    ColumnStates,
} from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";
import { useTablePreferences } from "@/lib/ui-preferences/useTablePreferences";

import { EditNoteModal } from "./EditNoteModalLite";
import { NotesHeader } from "./NotesHeader";
import { NotesTable } from "./components/NotesTable";
// import { NotesCards } from "./components/NotesCards";
import {
    COLUMNS,
    SORT_FIELD_BY_COLUMN,
    type ColumnId,
} from "./components/notes.constants";
import {
    type NotesTableViewState,
    type NotesQueryFilters,
    NOTES_TABLE_DEFAULT_STATE,
    toStoredNotes,
    fromStoredNotes,
} from "./components/notes.utils";

// ✅ Тип query-параметров эндпоинта позиции (ревизия №18)
type NotePositionParams = NonNullable<
    Parameters<typeof getNotePositionNotesNoteIdPositionGet>[1]
>;

export const NotesPageGL = () => {
    const queryClient = useQueryClient();
    const { toast } = useToast();
    const isMobile = useMediaQuery("(max-width: 1023px)");

    const {
        state: viewState,
        setState: setViewState,
        isRestored,
    } = useTablePreferences<NotesTableViewState>({
        tableKey: "notes",
        defaultState: NOTES_TABLE_DEFAULT_STATE,
        toStored: toStoredNotes,
        fromStored: fromStoredNotes,
    });

    const columnStates: ColumnStates<ColumnId> = viewState.columnStates;
    const search: string = viewState.search;
    const page: number = viewState.page;
    const pageSize = viewState.pageSize;

    const [jumpInput, setJumpInput] = useState("");
    const [filtersOpen, setFiltersOpen] = useState(false);

    const [deleteNoteId, setDeleteNoteId] = useState<string | null>(null);
    const [highlightedId, setHighlightedNoteId] = useState<string | null>(null);
    const [copyingNote, setCopyingNote] = useState<NoteResponseSchema | null>(
        null,
    );
    const [isCopyOpen, setIsCopyOpen] = useState(false);

    // ✅ COLUMNS as const → TId = TableColumnId (включая "actions")
    const { widths, handleMouseDown, resetWidths } = useResizableColumns(
        COLUMNS,
        "notes-table-widths",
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
        defaultColumnStates: NOTES_TABLE_DEFAULT_STATE.columnStates,
        search,
        onSearchChange: (s) => setViewState((prev) => ({ ...prev, search: s })),
        onColumnStatesChange: (states) =>
            setViewState((prev) => ({ ...prev, columnStates: states })),
        onPageReset: () => setPage(1),
        onResetAll: () => setViewState(NOTES_TABLE_DEFAULT_STATE),
        storageKey: "notes",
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

    const queryFilters: NotesQueryFilters = useMemo(
        () => ({
            search: search || undefined,
            // ✅ Точечный каст, без as any (гайд п.10)
            sort_by: sortColumnId
                ? (SORT_FIELD_BY_COLUMN[
                    sortColumnId
                ] as NotesQueryFilters["sort_by"])
                : undefined,
            sort_order: sortColumnId
                ? sortDirection === "desc"
                    ? SortOrder.desc
                    : SortOrder.asc
                : undefined,
            filter_doc_status: headerFilters.status,
            filter_author_id: headerFilters.authorId,
            filter_section_id: headerFilters.sectionId,
            // ✅ Отправляем ISO-строки (UTC)
            filter_updated_from: headerFilters.dateRange?.from
                ? startOfDay(headerFilters.dateRange.from).toISOString()
                : undefined,
            filter_updated_to: headerFilters.dateRange?.to
                ? endOfDay(headerFilters.dateRange.to).toISOString()
                : undefined,
        }),
        [search, sortColumnId, sortDirection, headerFilters],
    );

    const { data, isLoading, isFetching, refetch } = useGetNotesNotesGet(
        { skip: (page - 1) * pageSize, limit: pageSize, ...queryFilters },
        { query: { enabled: isRestored, placeholderData: keepPreviousData } },
    );

    const deleteMutation = useDeleteNoteNotesNoteIdDelete();
    const acquireLockMutation = useAcquireNoteLockNotesNoteIdLockPost();
    const releaseLockMutation = useReleaseNoteLockNotesNoteIdLockDelete();

    const {
        isModalOpen,
        editingItem: editingNote,
        readOnly,
        readOnlyReason,
        openEdit,
        openCreate,
        handleModalClose,
    } = useDocumentModal<NoteResponseSchema>({
        entityName: "Заметка",
        acquireLockFn: (args) =>
            acquireLockMutation.mutateAsync({ noteId: args.id }),
        releaseLockFn: (args) =>
            releaseLockMutation.mutateAsync({ noteId: args.id }),
    });

    useReleaseLockOnUnload({
        isOpen: isModalOpen,
        docId: editingNote?.id,
        readOnly: readOnly,
        apiBaseUrl: "/api/v1/notes",
    });

    const items = data?.data?.items ?? [];
    const total = data?.data?.total ?? 0;
    const totalPages: number = Math.max(1, Math.ceil(total / pageSize));

    useEffect(() => {
        if (!isRestored || data === undefined) return;
        if (page > totalPages) setPage(totalPages);
    }, [isRestored, data, page, totalPages, setPage]);

    useEffect(() => {
        if (highlightedId) {
            const timer = setTimeout(() => setHighlightedNoteId(null), 3000);
            return () => clearTimeout(timer);
        }
    }, [highlightedId]);

    // ✅ handleSaved(id, title?) — серверная позиция (ревизия №18)
    const handleSaved = useCallback(
        async (id: string, title?: string): Promise<void> => {
            await queryClient.invalidateQueries({ queryKey: ["notes"] });

            const refreshed = await refetch();
            const currentItems: NoteResponseSchema[] =
                refreshed.data?.data?.items ?? [];

            if (currentItems.some((item) => item.id === id)) {
                setHighlightedNoteId(id);
                toast({
                    title: "Сохранено",
                    description: title ? `Заметка «${title}» сохранена` : undefined,
                });
                return;
            }

            try {
                // ✅ Позиционные аргументы: noteId, затем query-параметры.
                // Явная аннотация проверяет на этапе компиляции, что набор параметров
                // позиции совпадает с набором параметров списка (инвариант №18).
                const positionParams: NotePositionParams = queryFilters;
                const res = await getNotePositionNotesNoteIdPositionGet(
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
                    description: `Запись «${title ?? "—"}» на странице ${targetPage} из ${totalPagesFromPos} (позиция ${position + 1})`,
                    action: (
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                                setPage(targetPage);
                                setHighlightedNoteId(id);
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
        if (!deleteNoteId) return;
        try {
            await deleteMutation.mutateAsync({ noteId: deleteNoteId });
            await refetch();
            toast({ title: "Заметка удалена" });
        } catch (error: unknown) {
            const err = error as {
                response?: { status?: number; data?: { detail?: string } };
            };
            toast({
                variant: "destructive",
                title: "Ошибка удаления",
                description:
                    err?.response?.status === 423
                        ? "Заметка заблокирована другим пользователем и не может быть удалена"
                        : err?.response?.data?.detail || "Не удалось удалить заметку",
            });
        } finally {
            // ✅ Диалог закрывается и при ошибке (гайд п.30.4)
            setDeleteNoteId(null);
        }
    }, [deleteNoteId, deleteMutation, refetch, toast]);

    // ✅ openCopy(item) — единое имя (гайд п.17)
    const openCopy = useCallback((item: NoteResponseSchema) => {
        setCopyingNote(item);
        setIsCopyOpen(true);
    }, []);

    const handleCopyModalClose = useCallback((open: boolean) => {
        setIsCopyOpen(open);
        if (!open) setCopyingNote(null);
    }, []);

    // ✅ Empty-state — вынесен в переменную, чтобы переиспользовать в NotesTable.emptyState
    //    и в мобильной ветке (NotesCards не имеет emptyState)
    const emptyState = (
        <div className="flex flex-col items-center justify-center text-muted-foreground py-12 text-center px-4">
            <ListFilter className="h-12 w-12 mb-4 opacity-20" />
            <p className="text-lg font-medium">
                {totalActiveFilters > 0 || search
                    ? "По вашему запросу ничего не найдено"
                    : "Заметок пока нет"}
            </p>
            <p className="text-sm mb-4">
                {totalActiveFilters > 0 || search
                    ? "Попробуйте изменить параметры поиска или фильтры"
                    : "Как только появятся заметки, они отобразятся здесь"}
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
                <NotesHeader
                    searchInput={searchInput}
                    onSearchInputChange={setSearchInput}
                    total={total}
                    isLoading={isFetching}
                    onRefresh={refetch}
                    onCreate={openCreate}
                    activeFiltersCount={totalActiveFilters}
                    onResetFilters={resetAllFilters}
                    onResetWidths={resetWidths}
                    authorIdFilter={headerFilters.authorId}
                    onAuthorIdFilterChange={(v) => setFilter("authorId", v)}
                    sectionIdFilter={headerFilters.sectionId}
                    onSectionIdFilterChange={(v) => setFilter("sectionId", v)}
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
                        // <NotesCards
                        //     items={items}
                        //     onEdit={openEdit}
                        //     onCopy={openCopy}
                        //     onDelete={setDeleteNoteId}
                        //     highlightedId={highlightedId}
                        //     isFetching={isFetching}
                        //     sortColumnId={sortColumnId}
                        // />
                        <div className="h-full flex items-center justify-center">
                            Нужно раскомментировать NotesCards
                        </div>
                    ) : (
                        <div className="h-full flex items-center justify-center">
                            {emptyState}
                        </div>
                    )
                ) : (
                    <NotesTable
                        items={items}
                        isFetching={isFetching}
                        widths={widths}
                        handleMouseDown={handleMouseDown}
                        columnStates={columnStates}
                        handleColumnChange={handleColumnChange}
                        highlightedId={highlightedId}
                        onEdit={openEdit}
                        onCopy={openCopy}
                        onDelete={setDeleteNoteId}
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

            <EditNoteModal
                open={isModalOpen}
                onOpenChange={handleModalClose}
                initialData={editingNote}
                onSaved={handleSaved}
                readOnly={readOnly}
                readOnlyReason={readOnlyReason}
            />

            {isCopyOpen && copyingNote && (
                <EditNoteModal
                    key={`copy-${copyingNote.id}`}
                    open={isCopyOpen}
                    onOpenChange={handleCopyModalClose}
                    initialData={null}
                    copyFromNote={copyingNote}
                    onSaved={handleSaved}
                    readOnly={false}
                />
            )}

            <AlertDialog
                open={!!deleteNoteId}
                onOpenChange={(open) => !open && setDeleteNoteId(null)}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Удалить заметку?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Заметка будет помечена как удалённая (мягкое удаление). Останется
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
};