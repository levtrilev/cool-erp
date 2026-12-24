// frontend/src/lib/document-form/useDocumentListPage.tsx
import { useState, useEffect, useMemo, useCallback } from "react";
import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ListFilter, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { useMediaQuery } from "@/components/hooks/useMediaQuery";
import { useResizableColumns } from "@/components/hooks/useResizableColumns";
import { useDocumentModal } from "@/lib/document-form/useDocumentModal";
import { useReleaseLockOnUnload } from "@/lib/document-form/useReleaseLockOnUnload";
import { useTableFilters, HeaderFiltersState } from "@/lib/ui-preferences/useTableFilters";
import { useTablePreferences } from "@/lib/ui-preferences/useTablePreferences";

import type {
    ColumnState,
    ColumnStates,
} from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";
import type { ResizableColumn } from "@/components/hooks/useResizableColumns";
import type { TablePreferenceSchemaInput } from "@/api/generated/coolERP.schemas";
import type { UiTablePreference } from "@/lib/ui-preferences/types";

export interface DocumentListViewState<TSortId extends string> {
    columnStates: ColumnStates<TSortId>;
    search: string;
    page: number;
    pageSize: number;
    headerFilters: HeaderFiltersState;
}

export interface DocumentListPageConfig<
    TItem extends { id: string },
    TQueryFilters,
    TSortId extends string,
    TColumnId extends string,
> {
    // ── preferences ──────────────────────────────────────────────
    tableKey: string;
    defaultState: DocumentListViewState<TSortId>;
    toStored: (state: DocumentListViewState<TSortId>) => TablePreferenceSchemaInput;
    fromStored: (
        stored: UiTablePreference | undefined,
        defaults: DocumentListViewState<TSortId>,
    ) => DocumentListViewState<TSortId>;
    columns: readonly ResizableColumn<TColumnId>[];
    widthsKey: string;

    // ── api ──────────────────────────────────────────────────────
    useList: (
        params: { skip: number; limit: number } & TQueryFilters,
        options: { query: { enabled: boolean } },
    ) => {
        data?: { data?: { items?: TItem[]; total?: number } | null };
        isLoading: boolean;
        isFetching: boolean;
        refetch: () => Promise<{
            data?: { data?: { items?: TItem[]; total?: number } | null };
        }>;
    };

    buildQueryFilters: (args: {
        search: string;
        sortBy: string | undefined;
        sortOrder: "asc" | "desc" | undefined;
        headerFilters: HeaderFiltersState;
    }) => TQueryFilters;

    getPosition: (
        id: string,
        params: TQueryFilters,
    ) => Promise<{ data?: { position?: number | null; total?: number } | null }>;

    // ── modal + locks ────────────────────────────────────────────
    entityName: string;
    apiBaseUrl: string;
    acquireLockFn: (args: { id: string }) => Promise<unknown>;
    releaseLockFn: (args: { id: string }) => Promise<unknown>;
    deleteFn: (args: { id: string }) => Promise<unknown>;
    deletePending: boolean;

    // ── domain texts ─────────────────────────────────────────────
    invalidateKey: string[];
    savedTexts: { title: string; entityLabel: string };
    deleteTexts: {
        deleted: string;
        locked423: string;
        genericError: string;
    };
    emptyTexts: {
        noData: string;
        noMatch: string;
        noDataHint: string;
        noMatchHint: string;
        resetLabel: string;
    };

    // ── optional ─────────────────────────────────────────────────
    getItemName?: (item: TItem) => string;
}

export function useDocumentListPage<
    TItem extends { id: string },
    TQueryFilters,
    TSortId extends string,
    TColumnId extends string,
>(config: DocumentListPageConfig<TItem, TQueryFilters, TSortId, TColumnId>) {
    const {
        tableKey,
        defaultState,
        toStored,
        fromStored,
        columns,
        widthsKey,
        useList,
        buildQueryFilters,
        getPosition,
        entityName,
        apiBaseUrl,
        acquireLockFn,
        releaseLockFn,
        deleteFn,
        deletePending,
        invalidateKey,
        savedTexts,
        deleteTexts,
        emptyTexts,
    } = config;

    const queryClient = useQueryClient();
    const { toast } = useToast();
    const isMobile = useMediaQuery("(max-width: 1023px)");

    // ── 1. Preferences ───────────────────────────────────────────
    const {
        state: viewState,
        setState: setViewState,
        isRestored,
    } = useTablePreferences<DocumentListViewState<TSortId>>({
        tableKey,
        defaultState,
        toStored,
        fromStored,
    });

    const columnStates = viewState.columnStates;
    const search = viewState.search;
    const page = viewState.page;
    const pageSize = viewState.pageSize;

    const [jumpInput, setJumpInput] = useState("");
    const [filtersOpen, setFiltersOpen] = useState(false);

    const [deleteId, setDeleteId] = useState<string | null>(null);
    const [highlightedId, setHighlightedId] = useState<string | null>(null);
    const [copyingItem, setCopyingItem] = useState<TItem | null>(null);
    const [isCopyOpen, setIsCopyOpen] = useState(false);

    // ── 2. Resizable columns ─────────────────────────────────────
    const { widths, handleMouseDown, resetWidths } = useResizableColumns(
        columns,
        widthsKey,
    );

    const setPage = useCallback(
        (next: number) => setViewState((prev) => ({ ...prev, page: next })),
        [setViewState],
    );

    // ── 3. Table filters ─────────────────────────────────────────
    const {
        searchInput,
        setSearchInput,
        headerFilters,
        setFilter,
        resetAllFilters,
        totalActiveFilters,
    } = useTableFilters({
        columnStates,
        defaultColumnStates: defaultState.columnStates,
        search,
        onSearchChange: (s) =>
            setViewState((prev) => ({ ...prev, search: s })),
        onColumnStatesChange: (states) =>
            setViewState((prev) => ({ ...prev, columnStates: states })),
        headerFilters: viewState.headerFilters,
        onHeaderFiltersChange: (f) =>
            setViewState((prev) => ({ ...prev, headerFilters: f })),
        onPageReset: () => setPage(1),
        onResetAll: () => setViewState(defaultState),
    });

    const setColumnStates = useCallback(
        (
            action:
                | ColumnStates<TSortId>
                | ((prev: ColumnStates<TSortId>) => ColumnStates<TSortId>),
        ) => {
            setViewState((prev) => ({
                ...prev,
                columnStates:
                    typeof action === "function"
                        ? action(prev.columnStates)
                        : action,
            }));
        },
        [setViewState],
    );

    // ── 4. Sort ──────────────────────────────────────────────────
    const sortColumnId = useMemo(
        () =>
            (Object.keys(columnStates) as TSortId[]).find(
                (id) => columnStates[id].sort !== null,
            ) ?? null,
        [columnStates],
    );
    const sortDirection = sortColumnId
        ? columnStates[sortColumnId].sort
        : null;

    const handleColumnChange = useCallback(
        (columnId: TSortId, patch: Partial<ColumnState>) => {
            setColumnStates((prev) => {
                const next: ColumnStates<TSortId> = {
                    ...prev,
                    [columnId]: { ...prev[columnId], ...patch },
                };
                if (patch.sort !== undefined && patch.sort !== null) {
                    for (const key of Object.keys(next) as TSortId[]) {
                        if (key !== columnId) next[key] = { ...next[key], sort: null };
                    }
                }
                return next;
            });
            setPage(1);
        },
        [setColumnStates, setPage],
    );

    // ── 5. Query filters + list ──────────────────────────────────
    const queryFilters = useMemo(
        () =>
            buildQueryFilters({
                search,
                sortBy: sortColumnId ?? undefined,
                sortOrder: sortDirection ?? undefined,
                headerFilters,
            }),
        [buildQueryFilters, search, sortColumnId, sortDirection, headerFilters],
    );

    const { data, isLoading, isFetching, refetch } = useList(
        { skip: (page - 1) * pageSize, limit: pageSize, ...queryFilters },
        { query: { enabled: isRestored } },
    );

    // ── 6. Modal + locks ─────────────────────────────────────────
    const {
        isModalOpen,
        editingItem,
        readOnly,
        readOnlyReason,
        openEdit,
        openCreate,
        handleModalClose,
    } = useDocumentModal<TItem>({
        entityName,
        acquireLockFn,
        releaseLockFn,
    });

    useReleaseLockOnUnload({
        isOpen: isModalOpen,
        docId: editingItem?.id,
        readOnly,
        apiBaseUrl,
    });

    // ── 7. Derived data ──────────────────────────────────────────
    const items = data?.data?.items ?? [];
    const total = data?.data?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));

    useEffect(() => {
        if (!isRestored || data === undefined) return;
        if (page > totalPages) setPage(totalPages);
    }, [isRestored, data, page, totalPages, setPage]);

    useEffect(() => {
        if (highlightedId) {
            const timer = setTimeout(() => setHighlightedId(null), 3000);
            return () => clearTimeout(timer);
        }
    }, [highlightedId]);

    // ── 8. handleSaved ───────────────────────────────────────────
    const handleSaved = useCallback(
        async (id: string, name?: string): Promise<void> => {
            await queryClient.invalidateQueries({ queryKey: invalidateKey });
            const refreshed = await refetch();
            const currentItems: TItem[] = refreshed.data?.data?.items ?? [];

            if (currentItems.some((item) => item.id === id)) {
                setHighlightedId(id);
                toast({
                    title: savedTexts.title,
                    description: name
                        ? `${savedTexts.entityLabel} «${name}» сохранён`
                        : undefined,
                });
                return;
            }

            try {
                const res = await getPosition(id, queryFilters);
                const position: number | null = res.data?.position ?? null;
                const totalFromPos: number = res.data?.total ?? 0;

                if (position === null) {
                    toast({
                        title: savedTexts.title,
                        description:
                            totalActiveFilters > 0 || search
                                ? "Запись не отображается в текущем списке: она не подходит под активные фильтры или условия поиска"
                                : "Запись не найдена в списке. Обновите страницу",
                    });
                    return;
                }

                const targetPage = Math.floor(position / pageSize) + 1;
                const totalPagesFromPos = Math.max(
                    1,
                    Math.ceil(totalFromPos / pageSize),
                );
                toast({
                    title: savedTexts.title,
                    description: `Запись «${name ?? "—"}» на странице ${targetPage} из ${totalPagesFromPos} (позиция ${position + 1})`,
                    action: (
                        <ToastAction
                            altText="Перейти"
                            onClick={() => {
                                setPage(targetPage);
                                setHighlightedId(id);
                            }}
                        >
                            Перейти
                        </ToastAction>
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
            invalidateKey,
            refetch,
            getPosition,
            queryFilters,
            pageSize,
            setPage,
            toast,
            totalActiveFilters,
            search,
            savedTexts,
        ],
    );

    // ── 9. handleDelete ──────────────────────────────────────────
    const handleDelete = useCallback(async () => {
        if (!deleteId) return;
        try {
            await deleteFn({ id: deleteId });
            await queryClient.invalidateQueries({ queryKey: invalidateKey });
            await refetch();
            toast({ title: deleteTexts.deleted });
        } catch (error: unknown) {
            const err = error as {
                response?: { status?: number; data?: { detail?: string } };
            };
            toast({
                variant: "destructive",
                title: "Ошибка удаления",
                description:
                    err?.response?.status === 423
                        ? deleteTexts.locked423
                        : err?.response?.data?.detail ||
                        deleteTexts.genericError,
            });
        } finally {
            setDeleteId(null);
        }
    }, [
        deleteId,
        deleteFn,
        queryClient,
        invalidateKey,
        refetch,
        toast,
        deleteTexts,
    ]);

    // ── 10. openCopy ─────────────────────────────────────────────
    const openCopy = useCallback((item: TItem) => {
        setCopyingItem(item);
        setIsCopyOpen(true);
    }, []);

    const handleCopyModalClose = useCallback((open: boolean) => {
        setIsCopyOpen(open);
        if (!open) setCopyingItem(null);
    }, []);

    // ── 11. emptyState ───────────────────────────────────────────
    const emptyState: ReactNode = (
        <div className="flex flex-col items-center justify-center text-muted-foreground py-12 text-center px-4">
            <ListFilter className="h-12 w-12 mb-4 opacity-20" />
            <p className="text-lg font-medium">
                {totalActiveFilters > 0 || search
                    ? emptyTexts.noMatch
                    : emptyTexts.noData}
            </p>
            <p className="text-sm mb-4">
                {totalActiveFilters > 0 || search
                    ? emptyTexts.noMatchHint
                    : emptyTexts.noDataHint}
            </p>
            {(totalActiveFilters > 0 || search) && (
                <Button variant="outline" onClick={resetAllFilters}>
                    <X className="h-4 w-4 mr-2" />
                    {emptyTexts.resetLabel}
                </Button>
            )}
        </div>
    );

    // ── 12. Return ───────────────────────────────────────────────
    return {
        viewState,
        setViewState,
        isRestored,
        columnStates,
        search,
        page,
        pageSize,
        setPage,
        jumpInput,
        setJumpInput,
        searchInput,
        setSearchInput,
        headerFilters,
        setFilter,
        resetAllFilters,
        totalActiveFilters,

        widths,
        handleMouseDown,
        resetWidths,
        sortColumnId,
        sortDirection,
        handleColumnChange,

        items,
        total,
        totalPages,
        isLoading,
        isFetching,
        refetch,

        isMobile,
        filtersOpen,
        setFiltersOpen,

        isModalOpen,
        editingItem,
        readOnly,
        readOnlyReason,
        openEdit,
        openCreate,
        handleModalClose,

        deleteId,
        setDeleteId,
        handleDelete,
        deletePending,

        isCopyOpen,
        copyingItem,
        openCopy,
        handleCopyModalClose,

        highlightedId,
        handleSaved,
        emptyState,
    };
}