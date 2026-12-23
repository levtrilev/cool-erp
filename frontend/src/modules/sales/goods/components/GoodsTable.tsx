// frontend/src/modules/sales/goods/components/GoodsTable.tsx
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
import type { SalesGoodsResponseSchema } from "@/api/generated/coolERP.schemas";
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
    SHOW_SECTION_COLUMN,
    type ColumnId,
    type TableColumnId,
} from "../goods.constants";
import {
    getGoodsGroupDate,
    type SalesGoodsResponseWithNames,
} from "../goods.utils";
import { DOC_STATUS_LABELS } from "../schemas";
import type {
    ColumnState,
    ColumnStates,
} from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";

interface GoodsTableProps {
    items: SalesGoodsResponseSchema[];
    isFetching: boolean;
    // ✅ isLoading не передаётся (гайд п.30.5): Page показывает DocumentListSkeleton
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
    onEdit: (item: SalesGoodsResponseSchema) => void;
    onCopy: (item: SalesGoodsResponseSchema) => void;
    onDelete: (id: string) => void;
    sortColumnId: ColumnId | null;
    /** ✅ Прокидывается в DocumentTable.emptyState (гайд п.5) */
    emptyState?: React.ReactNode;
}

/** ✅ Визуальные классы колонок — при производном columns (гайд п.30.7). */
const COLUMN_CLASSNAMES: Partial<Record<ColumnId, string>> = {
    name: "overflow-hidden",
    item_type_name: "overflow-hidden text-muted-foreground",
    description: "overflow-hidden text-muted-foreground",
    author_name: "overflow-hidden text-muted-foreground",
    doc_number: "overflow-hidden text-muted-foreground",
    doc_date: "text-xs text-muted-foreground",
    doc_status: "",
    updated_at: "text-xs text-muted-foreground",
};

export const GoodsTable = ({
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
}: GoodsTableProps) => {
    // ✅ RENDER_BY_ID — useMemo (React Compiler не подключён — гайд п.30.1)
    const RENDER_BY_ID = useMemo<
        Record<ColumnId, (item: SalesGoodsResponseSchema) => React.ReactNode>
    >(
        () => ({
            name: (item) => (
                <DocumentNameCell
                    value={item.name}
                    isLocked={item.is_editing_locked}
                    onEdit={() => onEdit(item)}
                />
            ),
            item_type_name: (item) => {
                const withNames = item as SalesGoodsResponseWithNames;
                return <NullableTextCell value={withNames.item_type_name} />;
            },
            description: (item) => <NullableTextCell value={item.description} />,
            author_name: (item) => {
                const withNames = item as SalesGoodsResponseWithNames;
                return <NullableTextCell value={withNames.author_name} />;
            },
            doc_number: (item) => {
                const value = item.doc_number ?? "—";
                return (
                    <span
                        className="truncate"
                        title={
                            item.doc_number && item.doc_number.length > 10
                                ? item.doc_number
                                : undefined
                        }
                    >
                        {value}
                    </span>
                );
            },
            doc_date: (item) => <DateCell iso={item.doc_date} />,
            doc_status: (item) => (
                <Badge variant="secondary">
                    {DOC_STATUS_LABELS[item.doc_status] ?? item.doc_status}
                </Badge>
            ),
            updated_at: (item) => <DateCell iso={item.updated_at} withTime />,
        }),
        [onEdit],
    );

    // ✅ columns — производный, useMemo (гайд п.30.1, п.30.7)
    const columns = useMemo<
        DocumentTableColumn<SalesGoodsResponseSchema, ColumnId>[]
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
        (item: SalesGoodsResponseSchema) => (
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

    // ✅ getGroupDate — useCallback, гейтинг внутри getGoodsGroupDate (п.16)
    const getGroupDate = useCallback(
        (item: SalesGoodsResponseSchema) =>
            getGoodsGroupDate(item, sortColumnId),
        [sortColumnId],
    );

    const minWidthClass = SHOW_SECTION_COLUMN
        ? "min-w-[1450px]"
        : "min-w-[1300px]";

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
                minWidthClass={minWidthClass}
                emptyState={emptyState}
            />
        </TooltipProvider>
    );
};