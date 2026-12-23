// frontend/src/modules/sales/orders/components/OrdersTable.tsx
import { useCallback, useMemo } from "react";
import { Copy, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import type { SalesOrderResponseSchema } from "@/api/generated/coolERP.schemas";
import {
    DocumentTable,
    type DocumentTableColumn,
} from "@/lib/reusable/DocumentTable/DocumentTable";
import {
    DocumentNameCell,
    NullableTextCell,
    DateCell,
} from "@/lib/reusable/DocumentTable/cells";
import {
    SORT_FILTER_COLUMNS,
    type ColumnId,
    type TableColumnId,
} from "../orders.constants";
import { DOC_STATUS_LABELS } from "../schemas";
import {
    getOrderGroupDate,
    type SalesOrderResponseWithNames,
} from "../orders.utils";
import type {
    ColumnState,
    ColumnStates,
} from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";

interface OrdersTableProps {
    items: SalesOrderResponseSchema[];
    isFetching: boolean;
    // ✅ isLoading убран (гайд п.30.5, п.3 остаточных): Page показывает DocumentListSkeleton
    widths: Record<TableColumnId, number>;
    handleMouseDown: (
        columnId: TableColumnId,
        e: React.MouseEvent,
    ) => void;
    columnStates: ColumnStates<ColumnId>;
    handleColumnChange: (
        id: ColumnId,
        patch: Partial<ColumnState>,
    ) => void;
    highlightedId: string | null;
    onEdit: (item: SalesOrderResponseSchema) => void;
    onCopy: (item: SalesOrderResponseSchema) => void;
    onDelete: (id: string) => void;
    sortColumnId: ColumnId | null;
    /** ✅ Прокидывается в DocumentTable.emptyState (п.2 остаточных) */
    emptyState?: React.ReactNode;
}

/** ✅ Визуальные классы колонок — при производном columns (гайд п.30.7, P3-1). */
const COLUMN_CLASSNAMES: Partial<Record<ColumnId, string>> = {
    doc_number: "overflow-hidden",
    doc_date: "text-xs text-muted-foreground",
    delivery_due_date: "text-xs font-medium text-amber-600 dark:text-amber-500",
    customer_name: "overflow-hidden text-muted-foreground",
    supplier_name: "overflow-hidden text-muted-foreground",
    doc_status: "",
    total_amount: "text-right tabular-nums font-medium",
    updated_at: "text-xs text-muted-foreground",
};

export const OrdersTable = ({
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
}: OrdersTableProps) => {
    // ✅ RENDER_BY_ID — useMemo (React Compiler не подключён — гайд п.30.1)
    const RENDER_BY_ID = useMemo<
        Record<ColumnId, (item: SalesOrderResponseSchema) => React.ReactNode>
    >(
        () => ({
            doc_number: (item) => (
                <DocumentNameCell
                    value={item.doc_number}
                    isLocked={item.is_editing_locked}
                    onEdit={() => onEdit(item)}
                />
            ),
            doc_date: (item) => <DateCell iso={item.doc_date} />,
            delivery_due_date: (item) => <DateCell iso={item.delivery_due_date} />,
            customer_name: (item) => {
                const withNames = item as SalesOrderResponseWithNames;
                return <NullableTextCell value={withNames.customer_name} />;
            },
            supplier_name: (item) => {
                const withNames = item as SalesOrderResponseWithNames;
                return <NullableTextCell value={withNames.supplier_name} />;
            },
            doc_status: (item) => (
                <Badge variant="secondary">
                    {DOC_STATUS_LABELS[item.doc_status] ?? item.doc_status}
                </Badge>
            ),
            total_amount: (item) => Number(item.total_amount).toFixed(2),
            updated_at: (item) => <DateCell iso={item.updated_at} withTime />,
        }),
        [onEdit],
    );

    // ✅ columns — производный, useMemo (гайд п.30.1, п.30.7)
    const columns = useMemo<
        DocumentTableColumn<SalesOrderResponseSchema, ColumnId>[]
    >(
        () =>
            SORT_FILTER_COLUMNS.map((def) => ({
                ...def,
                className: COLUMN_CLASSNAMES[def.id],
                renderCell: RENDER_BY_ID[def.id],
            })),
        [RENDER_BY_ID],
    );

    // ✅ actions — useCallback (гайд п.30.1)
    const actions = useCallback(
        (item: SalesOrderResponseSchema) => (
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
                            className="h-7 w-7 text-destructive"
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

    // ✅ getGroupDate — useCallback, гейтинг внутри getOrderGroupDate (P2-3)
    const getGroupDate = useCallback(
        (item: SalesOrderResponseSchema) =>
            getOrderGroupDate(item, sortColumnId),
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
                // ✅ isLoading не передаётся (гайд п.30.5): Page показывает DocumentListSkeleton
                getGroupDate={getGroupDate}
                actions={actions}
                minWidthClass="min-w-[1350px]"
                emptyState={emptyState}
            />
        </TooltipProvider>
    );
};