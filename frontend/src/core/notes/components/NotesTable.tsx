// frontend/src/core/notes/components/NotesTable.tsx
import { useCallback, useMemo } from "react";
import { Copy, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import type { NoteResponseSchema } from "@/api/generated/coolERP.schemas";
import {
    DocumentTable,
    type DocumentTableColumn,
} from "@/lib/reusable/DocumentTable";
import { DocumentNameCell, NullableTextCell, DateCell } from "@/lib/reusable/cells";
import { DOC_STATUS_LABELS } from "../schemas";
import {
    SORT_FILTER_COLUMNS,
    type ColumnId,
    type TableColumnId,
} from "../notes.constants";
import {
    getNoteGroupDate,
    type NoteResponseWithNames,
} from "../notes.utils";
import type { ColumnState, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";

interface NotesTableProps {
    items: NoteResponseSchema[];
    isFetching: boolean;
    widths: Record<TableColumnId, number>;
    handleMouseDown: (columnId: TableColumnId, e: React.MouseEvent) => void;
    columnStates: ColumnStates<ColumnId>;
    handleColumnChange: (id: ColumnId, patch: Partial<ColumnState>) => void;
    highlightedId: string | null;
    onEdit: (item: NoteResponseSchema) => void;
    onCopy: (item: NoteResponseSchema) => void;
    onDelete: (id: string) => void;
    sortColumnId: ColumnId | null;
    emptyState?: React.ReactNode;
}

const COLUMN_CLASSNAMES: Partial<Record<ColumnId, string>> = {
    title: "overflow-hidden",
    author_name: "overflow-hidden",
    doc_number: "overflow-hidden",
    doc_date: "text-xs text-muted-foreground",
    doc_status: "",
    section_name: "overflow-hidden",
    updated_at: "text-xs text-muted-foreground",
};

export const NotesTable = ({
    items,
    isFetching,
    widths,
    handleMouseDown,
    columnStates,
    handleColumnChange,
    highlightedId,
    onEdit,
    onCopy,
    onDelete,
    sortColumnId,
    emptyState,
}: NotesTableProps) => {
    const RENDER_BY_ID = useMemo<
        Record<ColumnId, (item: NoteResponseSchema) => React.ReactNode>
    >(
        () => ({
            title: (item) => (
                <DocumentNameCell
                    value={item.title}
                    isLocked={item.is_editing_locked}
                    onEdit={() => onEdit(item)}
                />
            ),
            author_name: (item) => {
                const withNames = item as NoteResponseWithNames;
                return <NullableTextCell value={withNames.author_name} />;
            },
            doc_number: (item) => (
                <NullableTextCell value={item.doc_number} />
            ),
            doc_date: (item) => <DateCell iso={item.doc_date} />,
            doc_status: (item) => (
                <Badge variant="secondary">
                    {DOC_STATUS_LABELS[item.doc_status] ?? item.doc_status}
                </Badge>
            ),
            section_name: (item) => {
                const withNames = item as NoteResponseWithNames;
                return <NullableTextCell value={withNames.section_name} />;
            },
            updated_at: (item) => <DateCell iso={item.updated_at} withTime />,
        }),
        [onEdit],
    );

    const columns = useMemo<
        DocumentTableColumn<NoteResponseSchema, ColumnId>[]
    >(
        () =>
            SORT_FILTER_COLUMNS.map((def) => ({
                ...def,
                className: COLUMN_CLASSNAMES[def.id],
                renderCell: RENDER_BY_ID[def.id],
            })),
        [RENDER_BY_ID],
    );

    const actions = useCallback(
        (item: NoteResponseSchema) => (
            <>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => onCopy(item)}
                        >
                            <Copy className="h-4 w-4" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                        <p>Копировать</p>
                    </TooltipContent>
                </Tooltip>

                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-destructive hover:text-destructive"
                            onClick={() => onDelete(item.id)}
                        >
                            <Trash2 className="h-4 w-4" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                        <p>Удалить</p>
                    </TooltipContent>
                </Tooltip>
            </>
        ),
        [onCopy, onDelete],
    );

    const getGroupDate = useCallback(
        (item: NoteResponseSchema) => getNoteGroupDate(item, sortColumnId),
        [sortColumnId],
    );

    return (
        <TooltipProvider delayDuration={300}>
            <DocumentTable
                items={items}
                columns={columns}
                widths={widths}
                handleMouseDown={handleMouseDown}
                columnStates={columnStates}
                handleColumnChange={handleColumnChange}
                highlightedId={highlightedId}
                isFetching={isFetching}
                getGroupDate={getGroupDate}
                actions={actions}
                emptyState={emptyState}
            />
        </TooltipProvider>
    );
};