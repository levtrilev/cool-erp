// frontend/src/modules/sales/orders/components/OrdersTable.tsx
import { Lock, Copy, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
    Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";
import type { SalesOrderResponseSchema } from "@/api/generated/coolERP.schemas";
import { DocumentTable, type DocumentTableColumn } from "@/lib/reusable/DocumentTable";
import { SORT_FILTER_COLUMNS } from "../orders.constants";
import { DOC_STATUS_LABELS } from "../schemas";
import type { SalesOrderResponseWithNames } from "../orders.utils";
import type { ColumnState, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import type { useResizableColumns } from "@/components/hooks/useResizableColumns";

interface OrdersTableProps {
    items: SalesOrderResponseSchema[];
    isFetching: boolean;
    isLoading: boolean;
    widths: ReturnType<typeof useResizableColumns>["widths"];
    handleMouseDown: ReturnType<typeof useResizableColumns>["handleMouseDown"];
    columnStates: ColumnStates;
    handleColumnChange: (id: string, patch: Partial<ColumnState>) => void;
    highlightedId: string | null;
    onEdit: (item: SalesOrderResponseSchema) => void;
    onCopy: (item: SalesOrderResponseSchema) => void;
    onDelete: (id: string) => void;
    sortColumnId: string | null;
}

export const OrdersTable = ({
    items, isFetching, isLoading, widths, handleMouseDown,
    columnStates, handleColumnChange, highlightedId, onEdit, onCopy, onDelete, sortColumnId,
}: OrdersTableProps) => {
    const formatDate = (iso: string | null | undefined) => {
        if (!iso) return "—";
        return new Date(iso).toLocaleString("ru-RU", { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    };
    const formatDocDate = (iso: string | null | undefined) => {
        if (!iso) return "—";
        return new Date(iso).toLocaleDateString("ru-RU");
    };

    const withTooltip = (content: React.ReactNode, tooltipText: string | null | undefined) => {
        if (!tooltipText || tooltipText === "—") return content;
        return (
            <Tooltip>
                <TooltipTrigger asChild>{content}</TooltipTrigger>
                <TooltipContent><p className="max-w-[300px] break-words">{tooltipText}</p></TooltipContent>
            </Tooltip>
        );
    };

    const columns: DocumentTableColumn<SalesOrderResponseSchema>[] = [
        {
            id: "doc_number",
            className: "overflow-hidden",
            renderCell: (item) => withTooltip(
                <button type="button" onClick={() => onEdit(item)} className="text-left text-link hover:underline font-medium truncate block w-full">
                    {item.is_editing_locked && <Lock className="inline h-3 w-3 mr-1 text-amber-500" />}
                    {item.doc_number ?? "Без номера"}
                </button>,
                item.doc_number ?? "Без номера",
            ),
        },
        { id: "doc_date", className: "text-xs text-muted-foreground", renderCell: (item) => formatDocDate(item.doc_date) },
        {
            id: "delivery_due_date",
            className: "text-xs font-medium text-amber-600 dark:text-amber-500",
            renderCell: (item) => item.delivery_due_date ? formatDocDate(item.delivery_due_date) : "—",
        },
        {
            id: "customer_name",
            className: "overflow-hidden text-muted-foreground",
            // ✅ без as any — тип-расширение
            renderCell: (item) => {
                const withNames = item as SalesOrderResponseWithNames;
                return withTooltip(<div className="truncate">{withNames.customer_name || "—"}</div>, withNames.customer_name);
            },
        },
        {
            id: "supplier_name",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item) => {
                const withNames = item as SalesOrderResponseWithNames;
                return withTooltip(<div className="truncate">{withNames.supplier_name || "—"}</div>, withNames.supplier_name);
            },
        },
        {
            id: "doc_status",
            renderCell: (item) => (
                <Badge variant="secondary">{DOC_STATUS_LABELS[item.doc_status] ?? item.doc_status}</Badge>
            ),
        },
        {
            id: "total_amount",
            className: "text-right tabular-nums font-medium",
            renderCell: (item) => Number(item.total_amount).toFixed(2),
        },
        { id: "updated_at", className: "text-xs text-muted-foreground", renderCell: (item) => formatDate(item.updated_at) },
    ];

    const getGroupDate = (item: SalesOrderResponseSchema) => {
        if (sortColumnId === "updated_at") {
            return item.updated_at ? new Date(item.updated_at).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }) : "Без даты";
        }
        if (sortColumnId === "doc_date") {
            return item.doc_date ? new Date(item.doc_date).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }) : "Без даты";
        }
        if (sortColumnId === "delivery_due_date") {
            return item.delivery_due_date ? new Date(item.delivery_due_date).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }) : "Без даты";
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
                minWidthClass="min-w-[1350px]"
                actions={(item) => (
                    <>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onCopy(item)}><Copy className="h-4 w-4" /></Button>
                            </TooltipTrigger>
                            <TooltipContent><p>Копировать</p></TooltipContent>
                        </Tooltip>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => onDelete(item.id)}><Trash2 className="h-4 w-4" /></Button>
                            </TooltipTrigger>
                            <TooltipContent><p>Удалить</p></TooltipContent>
                        </Tooltip>
                    </>
                )}
            />
        </TooltipProvider>
    );
};