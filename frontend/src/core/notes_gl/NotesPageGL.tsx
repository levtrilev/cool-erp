// frontend/src/core/notes_gl/NotesPageGL.tsx
import { useCallback } from "react";
import { startOfDay, endOfDay } from "date-fns";
import { keepPreviousData } from "@tanstack/react-query";
import { useDocumentListPage } from "@/lib/document-form/useDocumentListPage";
import { DocumentListPage } from "@/lib/reusable/DocumentTable/DocumentListPage";
import {
    useGetNotesNotesGet,
    useDeleteNoteNotesNoteIdDelete,
    useAcquireNoteLockNotesNoteIdLockPost,
    useReleaseNoteLockNotesNoteIdLockDelete,
    getNotePositionNotesNoteIdPositionGet,
} from "@/api/generated/notes/notes";
import {
    type NoteResponseSchema,
    SortOrder,
} from "@/api/generated/coolERP.schemas";
import { NotesHeader } from "./NotesHeader";
import { NotesTable } from "./components/NotesTable";
import { NotesCards } from "./components/NotesCards";
import { EditNoteModal } from "./EditNoteModalLite";
import {
    COLUMNS,
    SORT_FIELD_BY_COLUMN,
    type ColumnId,
    type TableColumnId,
} from "./notes.constants";
import {
    type NotesQueryFilters,
    NOTES_TABLE_DEFAULT_STATE,
    toStoredNotes,
    fromStoredNotes,
} from "./notes.utils";

export const NotesPageGL = () => {
    const deleteMutation = useDeleteNoteNotesNoteIdDelete();
    const acquireLockMutation = useAcquireNoteLockNotesNoteIdLockPost();
    const releaseLockMutation = useReleaseNoteLockNotesNoteIdLockDelete();

    const list = useDocumentListPage<
        NoteResponseSchema,
        NotesQueryFilters,
        ColumnId,
        TableColumnId
    >({
        tableKey: "notes",
        defaultState: NOTES_TABLE_DEFAULT_STATE,
        toStored: toStoredNotes,
        fromStored: fromStoredNotes,
        columns: COLUMNS,
        widthsKey: "notes-table-widths",

        useList: (params, options) =>
            useGetNotesNotesGet(params, {
                query: {
                    enabled: options.query.enabled,
                    placeholderData: keepPreviousData,
                },
            }),
        buildQueryFilters: ({ search, sortBy, sortOrder, headerFilters }) => ({
            search: search || undefined,
            sort_by: sortBy
                ? (SORT_FIELD_BY_COLUMN[sortBy] as NotesQueryFilters["sort_by"])
                : undefined,
            sort_order: sortBy
                ? sortOrder === "desc"
                    ? SortOrder.desc
                    : SortOrder.asc
                : undefined,
            filter_doc_status: headerFilters.status,
            filter_author_id: headerFilters.authorId,
            filter_section_id: headerFilters.sectionId,
            filter_updated_from: headerFilters.dateRange?.from
                ? startOfDay(headerFilters.dateRange.from).toISOString()
                : undefined,
            filter_updated_to: headerFilters.dateRange?.to
                ? endOfDay(headerFilters.dateRange.to).toISOString()
                : undefined,
        }),
        getPosition: (id, params) =>
            getNotePositionNotesNoteIdPositionGet(id, params),

        entityName: "Заметка",
        apiBaseUrl: "/api/v1/notes",
        acquireLockFn: (args) =>
            acquireLockMutation.mutateAsync({ noteId: args.id }),
        releaseLockFn: (args) =>
            releaseLockMutation.mutateAsync({ noteId: args.id }),
        deleteFn: (args) =>
            deleteMutation.mutateAsync({ noteId: args.id }),
        deletePending: deleteMutation.isPending,

        invalidateKey: ["notes"],
        savedTexts: { title: "Сохранено", entityLabel: "Заметка" },
        deleteTexts: {
            deleted: "Заметка удалена",
            locked423:
                "Заметка заблокирована другим пользователем и не может быть удалена",
            genericError: "Не удалось удалить заметку",
        },
        emptyTexts: {
            noData: "Заметок пока нет",
            noMatch: "По вашему запросу ничего не найдено",
            noDataHint: "Как только появятся заметки, они отобразятся здесь",
            noMatchHint: "Попробуйте изменить параметры поиска или фильтры",
            resetLabel: "Сбросить фильтры",
        },
    });

    const renderHeader = useCallback(
        () => (
            <NotesHeader
                searchInput={list.searchInput}
                onSearchInputChange={list.setSearchInput}
                total={list.total}
                isLoading={list.isFetching}
                onRefresh={list.refetch}
                onCreate={list.openCreate}
                activeFiltersCount={list.totalActiveFilters}
                onResetFilters={list.resetAllFilters}
                onResetWidths={list.resetWidths}
                sortColumnId={list.sortColumnId}
                sortDirection={list.sortDirection}
                authorIdFilter={list.headerFilters.authorId}
                onAuthorIdFilterChange={(v) => list.setFilter("authorId", v)}
                sectionIdFilter={list.headerFilters.sectionId}
                onSectionIdFilterChange={(v) => list.setFilter("sectionId", v)}
                statusFilter={list.headerFilters.status}
                onStatusFilterChange={(v) => list.setFilter("status", v)}
                dateRange={list.headerFilters.dateRange}
                onDateRangeChange={(r) => list.setFilter("dateRange", r)}
                isMobile={list.isMobile}
                filtersOpen={list.filtersOpen}
                onToggleFilters={() => list.setFiltersOpen((v) => !v)}
            />
        ),
        [list],
    );

    return (
        <DocumentListPage
            renderHeader={renderHeader}
            renderTable={() => (
                <NotesTable
                    items={list.items}
                    isFetching={list.isFetching}
                    widths={list.widths}
                    handleMouseDown={list.handleMouseDown}
                    columnStates={list.columnStates}
                    handleColumnChange={list.handleColumnChange}
                    highlightedId={list.highlightedId}
                    onEdit={list.openEdit}
                    onCopy={list.openCopy}
                    onDelete={list.setDeleteId}
                    sortColumnId={list.sortColumnId}
                    emptyState={list.emptyState}
                />
            )}
            renderCards={() => (
                <NotesCards
                    items={list.items}
                    isFetching={list.isFetching}
                    highlightedId={list.highlightedId}
                    onEdit={list.openEdit}
                    onCopy={list.openCopy}
                    onDelete={list.setDeleteId}
                    sortColumnId={list.sortColumnId}
                />
            )}
            renderEditModal={() => (
                <EditNoteModal
                    open={list.isModalOpen}
                    onOpenChange={list.handleModalClose}
                    initialData={list.editingItem}
                    onSaved={list.handleSaved}
                    readOnly={list.readOnly}
                    readOnlyReason={list.readOnlyReason}
                />
            )}
            renderCopyModal={() => (
                <EditNoteModal
                    key={`copy-${list.copyingItem?.id}`}
                    open={list.isCopyOpen}
                    onOpenChange={list.handleCopyModalClose}
                    initialData={null}
                    copyFromNote={list.copyingItem}
                    onSaved={list.handleSaved}
                    readOnly={false}
                />
            )}
            isRestored={list.isRestored}
            isLoading={list.isLoading}
            isFetching={list.isFetching}
            isMobile={list.isMobile}
            itemsLength={list.items.length}
            emptyState={list.emptyState}
            page={list.page}
            pageSize={list.pageSize}
            total={list.total}
            jumpInput={list.jumpInput}
            onPageChange={list.setPage}
            onPageSizeChange={(val) =>
                list.setViewState((prev) => ({
                    ...prev,
                    pageSize: val,
                    page: 1,
                }))
            }
            onJumpInputChange={list.setJumpInput}
            deleteId={list.deleteId}
            onDeleteIdChange={list.setDeleteId}
            onDelete={list.handleDelete}
            deletePending={list.deletePending}
            deleteDialogTitle="Удалить заметку?"
            deleteDialogDescription="Заметка будет помечена как удалённая (мягкое удаление). Останется в БД для аудита, но перестанет отображаться в списках."
            isCopyOpen={list.isCopyOpen}
        />
    );
};