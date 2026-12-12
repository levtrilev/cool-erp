// frontend/src/modules/sales/goods/components/GoodsTable.tsx
import { Lock, Copy, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import type { SalesGoodsResponseSchema } from "@/api/generated/coolERP.schemas";
import { DocumentTable, type DocumentTableColumn } from "@/lib/reusable/DocumentTable";
import { GOODS_SORT_FILTER_COLUMNS, SHOW_SECTION_COLUMN } from "../goods.constants";
import type { ColumnState, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import type { useResizableColumns } from "@/components/hooks/useResizableColumns";

/** ✅ Метки статусов (совпадают с бэкендом) */
const DOC_STATUS_LABELS: Record<string, string> = {
    draft: "Черновик",
    pending: "На утверждении",
    approved: "Утверждён",
    active: "Действует",
    archived: "Архив",
};

interface GoodsTableProps {
    items: SalesGoodsResponseSchema[];
    isFetching: boolean;
    isLoading: boolean;
    widths: ReturnType<typeof useResizableColumns>["widths"];
    handleMouseDown: ReturnType<typeof useResizableColumns>["handleMouseDown"];
    columnStates: ColumnStates;
    handleColumnChange: (id: string, patch: Partial<ColumnState>) => void;
    highlightedId: string | null;
    onEdit: (item: SalesGoodsResponseSchema) => void;
    onCopy: (item: SalesGoodsResponseSchema) => void;
    onDelete: (id: string) => void;
    sortColumnId: string | null;
}

export const GoodsTable = ({
    items, isFetching, isLoading, widths, handleMouseDown,
    columnStates, handleColumnChange, highlightedId, onEdit, onCopy, onDelete, sortColumnId,
}: GoodsTableProps) => {
    const formatDate = (iso: string | null | undefined) => {
        if (!iso) return "—";
        return new Date(iso).toLocaleString("ru-RU", { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    };
    const formatDocDate = (iso: string | null | undefined) => {
        if (!iso) return "—";
        return new Date(iso).toLocaleDateString("ru-RU");
    };

    // Обертка для тултипа (чтобы не дублировать код)
    const withTooltip = (content: React.ReactNode, tooltipText: string | null | undefined) => {
        if (!tooltipText) return content;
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

    const columns: DocumentTableColumn<SalesGoodsResponseSchema>[] = [
        {
            id: "name",
            className: "overflow-hidden",
            renderCell: (item) => withTooltip(
                <button type="button" onClick={() => onEdit(item)} className="text-left text-link hover:underline font-medium truncate block w-full">
                    {item.is_editing_locked && <Lock className="inline h-3 w-3 mr-1 text-amber-500" />}
                    {item.name}
                </button>,
                item.name
            ),
        },
        {
            id: "item_type_name",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item) => withTooltip(
                <div className="truncate">{item.item_type_name || "—"}</div>,
                item.item_type_name
            )
        },
        {
            id: "description",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item) => withTooltip(
                <div className="truncate">{item.description || "—"}</div>,
                item.description
            )
        },
        {
            id: "author_name",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item) => withTooltip(
                <div className="truncate">{item.author_name || "—"}</div>,
                item.author_name
            )
        },
        {
            id: "doc_number",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item) => withTooltip(
                <div className="truncate">{item.doc_number || "—"}</div>,
                // ✅ Тултип только если номер длиннее 10 символов
                item.doc_number && item.doc_number.length > 10 ? item.doc_number : undefined
            )
        },
        { id: "doc_date", className: "text-xs text-muted-foreground", renderCell: (item) => formatDocDate(item.doc_date) },
        {
            id: "doc_status",
            renderCell: (item) => (
                <Badge variant="secondary">
                    {DOC_STATUS_LABELS[item.doc_status] ?? item.doc_status}
                </Badge>
            ),
        },
        ...(SHOW_SECTION_COLUMN ? [{
            id: "section_name",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item: SalesGoodsResponseSchema) => withTooltip(
                <div className="truncate">{item.section_name || "—"}</div>,
                item.section_name
            )
        }] : []),
        { id: "updated_at", className: "text-xs text-muted-foreground", renderCell: (item) => formatDate(item.updated_at) },
    ];

    const getGroupDate = (item: SalesGoodsResponseSchema) => {
        if (sortColumnId === "updated_at") {
            return item.updated_at ? new Date(item.updated_at).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }) : "Без даты";
        }
        if (sortColumnId === "doc_date") {
            return item.doc_date ? new Date(item.doc_date).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }) : "Без даты";
        }
        return null;
    };

    const minWidthClass = SHOW_SECTION_COLUMN ? "min-w-[1450px]" : "min-w-[1300px]";

    return (
        <TooltipProvider delayDuration={300}>
            <DocumentTable
                items={items}
                columns={columns}
                columnDefs={GOODS_SORT_FILTER_COLUMNS}
                widths={widths}
                handleMouseDown={handleMouseDown}
                columnStates={columnStates}
                handleColumnChange={handleColumnChange}
                highlightedId={highlightedId}
                isFetching={isFetching}
                isLoading={isLoading}
                getGroupDate={getGroupDate}
                minWidthClass={minWidthClass}
                actions={(item) => (
                    <>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onCopy(item)}>
                                    <Copy className="h-4 w-4" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                                <p>Копировать</p>
                            </TooltipContent>
                        </Tooltip>

                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => onDelete(item.id)}>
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