// frontend/src/modules/sales/item_types/components/ItemTypesTable.tsx
import { Lock, Copy, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { SalesItemTypeResponseSchema } from "@/api/generated/coolERP.schemas";
import { DocumentTable, type DocumentTableColumn } from "@/lib/reusable/DocumentTable";
import { ITEM_TYPES_SORT_COLUMNS } from "../item-types.constants";
import { ITEM_CLASS_LABELS } from "../schemas";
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

interface ItemTypesTableProps {
    items: SalesItemTypeResponseSchema[];
    isFetching: boolean;
    isLoading: boolean;
    widths: ReturnType<typeof useResizableColumns>["widths"];
    handleMouseDown: ReturnType<typeof useResizableColumns>["handleMouseDown"];
    columnStates: ColumnStates;
    handleColumnChange: (id: string, patch: Partial<ColumnState>) => void;
    highlightedId: string | null;
    onEdit: (item: SalesItemTypeResponseSchema) => void;
    onCopy: (item: SalesItemTypeResponseSchema) => void;
    onDelete: (id: string) => void;
    sortColumnId: string | null;
}

export const ItemTypesTable = ({
    items, isFetching, isLoading, widths, handleMouseDown,
    columnStates, handleColumnChange, highlightedId, onEdit, onCopy, onDelete, sortColumnId,
}: ItemTypesTableProps) => {
    const formatDate = (iso: string | null | undefined) => {
        if (!iso) return "—";
        return new Date(iso).toLocaleString("ru-RU", { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    };

    const withTooltip = (content: React.ReactNode, text: string | null | undefined) => {
        if (!text || text === "—") return content;
        return (
            <Tooltip>
                <TooltipTrigger asChild>{content}</TooltipTrigger>
                <TooltipContent><p className="max-w-[300px] break-words">{text}</p></TooltipContent>
            </Tooltip>
        );
    };

    const columns: DocumentTableColumn<SalesItemTypeResponseSchema>[] = [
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
            id: "item_class",
            renderCell: (item) => (
                <Badge variant="secondary">
                    {ITEM_CLASS_LABELS[item.item_class] ?? item.item_class}
                </Badge>
            ),
        },
        {
            id: "vat_rate",
            className: "text-right tabular-nums",
            renderCell: (item) => Number(item.vat_rate).toFixed(2)
        },
        {
            id: "base_uom",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item) => withTooltip(<div className="truncate">{item.base_uom ?? "—"}</div>, item.base_uom)
        },
        {
            id: "author_name",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item: any) => withTooltip(<div className="truncate">{item.author_name ?? "—"}</div>, item.author_name)
        },
        {
            id: "section_name",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item: any) => withTooltip(<div className="truncate">{item.section_name ?? "—"}</div>, item.section_name)
        },
        // ✅ ДОБАВЛЕНА КОЛОНКА СТАТУС
        {
            id: "doc_status",
            renderCell: (item) => (
                <Badge variant="secondary">
                    {DOC_STATUS_LABELS[item.doc_status] ?? item.doc_status}
                </Badge>
            ),
        },
        {
            id: "doc_number",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item) => withTooltip(<div className="truncate">{item.doc_number ?? "—"}</div>, item.doc_number)
        },
        {
            id: "updated_at",
            className: "text-xs text-muted-foreground",
            renderCell: (item) => formatDate(item.updated_at)
        },
    ];

    const getGroupDate = (item: SalesItemTypeResponseSchema) => {
        if (sortColumnId === "updated_at") {
            return item.updated_at ? new Date(item.updated_at).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }) : "Без даты";
        }
        return null;
    };

    return (
        <TooltipProvider delayDuration={300}>
            <DocumentTable
                items={items}
                columns={columns}
                columnDefs={ITEM_TYPES_SORT_COLUMNS}
                widths={widths}
                handleMouseDown={handleMouseDown}
                columnStates={columnStates}
                handleColumnChange={handleColumnChange}
                highlightedId={highlightedId}
                isFetching={isFetching}
                isLoading={isLoading}
                getGroupDate={getGroupDate}
                // ✅ Увеличили min-width до 1350px, так как добавилась колонка Статус
                minWidthClass="min-w-[1350px]"
                actions={(item) => (
                    <>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onCopy(item)}>
                                    <Copy className="h-4 w-4" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent><p>Копировать</p></TooltipContent>
                        </Tooltip>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => onDelete(item.id)}>
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent><p>Удалить</p></TooltipContent>
                        </Tooltip>
                    </>
                )}
            />
        </TooltipProvider>
    );
};