// frontend/src/core/notes/components/NotesTable.tsx
import { Lock, Copy, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import type { NoteResponseSchema } from "@/api/generated/coolERP.schemas";
import { DocumentTable, type DocumentTableColumn } from "@/lib/reusable/DocumentTable";
import { DOC_STATUS_LABELS } from "../schemas";
import { SORT_FILTER_COLUMNS } from "../notes.constants";
import type { useResizableColumns } from "@/components/hooks/useResizableColumns";
import type { ColumnState, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";

interface NotesTableProps {
    items: NoteResponseSchema[];
    isFetching: boolean;
    isLoading: boolean;
    widths: ReturnType<typeof useResizableColumns>["widths"];
    handleMouseDown: ReturnType<typeof useResizableColumns>["handleMouseDown"];
    columnStates: ColumnStates;
    handleColumnChange: (id: string, patch: Partial<ColumnState>) => void;
    highlightedId: string | null;
    onEdit: (item: NoteResponseSchema) => void;
    onCopy: (item: NoteResponseSchema) => void;
    onDelete: (id: string) => void;
    sortColumnId: string | null;
}

export const NotesTable = ({
    items,
    isFetching,
    isLoading,
    widths,
    handleMouseDown,
    columnStates,
    handleColumnChange,
    highlightedId,
    onEdit,
    onCopy,
    onDelete,
    sortColumnId,
}: NotesTableProps) => {
    const formatDate = (iso: string | null | undefined) => {
        if (!iso) return "—";
        return new Date(iso).toLocaleString("ru-RU", {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
        });
    };

    const formatDocDate = (iso: string | null | undefined) => {
        if (!iso) return "—";
        return new Date(iso).toLocaleDateString("ru-RU");
    };

    // Обертка для тултипа (чтобы не дублировать код)
    const withTooltip = (content: React.ReactNode, tooltipText: string | null | undefined) => {
        if (!tooltipText || tooltipText === "—") return content;
        return (
            <Tooltip>
                <TooltipTrigger asChild>
                    {content}
                </TooltipTrigger>
                <TooltipContent>
                    <p className="max-w-[300px] break-words">{tooltipText}</p>
                </TooltipContent>
            </Tooltip>
        );
    };

    // ✅ Только бизнес-логика: как рендерить ячейки заметок
    const columns: DocumentTableColumn<NoteResponseSchema>[] = [
        {
            id: "title",
            className: "overflow-hidden",
            renderCell: (item) => withTooltip(
                <button
                    type="button"
                    onClick={() => onEdit(item)}
                    className="text-left text-link hover:text-link-hover hover:underline underline-offset-2 font-medium cursor-pointer w-full truncate block focus:outline-none focus:ring-2 focus:ring-link focus:ring-offset-1 rounded-sm transition-colors"
                >
                    {item.is_editing_locked && (
                        <Lock className="inline h-3 w-3 mr-1 text-amber-500" />
                    )}
                    {item.title}
                </button>,
                item.title
            ),
        },
        {
            id: "author_name",
            className: "overflow-hidden",
            renderCell: (item) => withTooltip(
                <div className="truncate">{(item as any).author_name ?? "—"}</div>,
                (item as any).author_name
            ),
        },
        {
            id: "doc_number",
            className: "overflow-hidden",
            renderCell: (item) => withTooltip(
                <div className="truncate">{item.doc_number ?? "—"}</div>,
                item.doc_number
            ),
        },
        {
            id: "doc_date",
            renderCell: (item) => formatDocDate(item.doc_date),
        },
        {
            id: "doc_status",
            renderCell: (item) => (
                <Badge variant="secondary">
                    {DOC_STATUS_LABELS[item.doc_status] ?? item.doc_status}
                </Badge>
            ),
        },
        {
            id: "section_name",
            className: "overflow-hidden",
            renderCell: (item) => withTooltip(
                <div className="truncate">
                    {(item as NoteResponseSchema & { section_name?: string }).section_name ?? "—"}
                </div>,
                (item as NoteResponseSchema & { section_name?: string }).section_name
            ),
        },
        {
            id: "updated_at",
            className: "text-xs text-muted-foreground",
            renderCell: (item) => formatDate(item.updated_at),
        },
    ];

    // ✅ Функция для получения заголовка группы (только для дат)
    const getGroupDate = (item: NoteResponseSchema) => {
        if (sortColumnId === "doc_date") {
            return item.doc_date
                ? new Date(item.doc_date).toLocaleDateString("ru-RU", {
                    day: "numeric", month: "long", year: "numeric",
                })
                : "Без даты";
        }
        if (sortColumnId === "updated_at") {
            return item.updated_at
                ? new Date(item.updated_at).toLocaleDateString("ru-RU", {
                    day: "numeric", month: "long", year: "numeric",
                })
                : "Без даты";
        }
        return null;
    };

    return (
        <TooltipProvider delayDuration={300}>
            <DocumentTable
                items={items}
                columns={columns}
                columnDefs={SORT_FILTER_COLUMNS}
                widths={widths}
                handleMouseDown={handleMouseDown}
                columnStates={columnStates}
                handleColumnChange={handleColumnChange}
                highlightedId={highlightedId}
                isFetching={isFetching}
                isLoading={isLoading}
                getGroupDate={getGroupDate}
                actions={(item) => (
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
                )}
            />
        </TooltipProvider>
    );
};