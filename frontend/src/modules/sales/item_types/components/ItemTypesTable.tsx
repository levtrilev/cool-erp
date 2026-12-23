// frontend/src/modules/sales/item_types/components/ItemTypesTable.tsx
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
import type { SalesItemTypeResponseSchema } from "@/api/generated/coolERP.schemas";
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
} from "../item-types.constants";
import { ITEM_CLASS_LABELS, DOC_STATUS_LABELS } from "../schemas";
import {
    getItemTypeGroupDate,
    type SalesItemTypeResponseWithNames,
} from "../item-types.utils";
import type {
    ColumnState,
    ColumnStates,
} from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";

interface ItemTypesTableProps {
    items: SalesItemTypeResponseSchema[];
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
    onEdit: (item: SalesItemTypeResponseSchema) => void;
    onCopy: (item: SalesItemTypeResponseSchema) => void;
    onDelete: (id: string) => void;
    sortColumnId: ColumnId | null;
    /** ✅ Прокидывается в DocumentTable.emptyState (гайд п.5) */
    emptyState?: React.ReactNode;
}

/** ✅ Визуальные классы колонок — при производном columns (гайд п.30.7). */
const COLUMN_CLASSNAMES: Partial<Record<ColumnId, string>> = {
    name: "overflow-hidden",
    item_class: "",
    vat_rate: "text-right tabular-nums",
    base_uom: "overflow-hidden text-muted-foreground",
    author_name: "overflow-hidden text-muted-foreground",
    section_name: "overflow-hidden text-muted-foreground",
    doc_status: "",
    doc_number: "overflow-hidden text-muted-foreground",
    updated_at: "text-xs text-muted-foreground",
};

export const ItemTypesTable = ({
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
}: ItemTypesTableProps) => {
    // ✅ RENDER_BY_ID — useMemo (React Compiler не подключён — гайд п.30.1)
    const RENDER_BY_ID = useMemo<
        Record<ColumnId, (item: SalesItemTypeResponseSchema) => React.ReactNode>
    >(
        () => ({
            name: (item) => (
                <DocumentNameCell
                    value={item.name}
                    isLocked={item.is_editing_locked}
                    onEdit={() => onEdit(item)}
                />
            ),
            item_class: (item) => (
                <Badge variant="secondary">
                    {ITEM_CLASS_LABELS[item.item_class] ?? item.item_class}
                </Badge>
            ),
            vat_rate: (item) => Number(item.vat_rate).toFixed(2),
            base_uom: (item) => <NullableTextCell value={item.base_uom} />,
            author_name: (item) => {
                const withNames = item as SalesItemTypeResponseWithNames;
                return <NullableTextCell value={withNames.author_name} />;
            },
            section_name: (item) => {
                const withNames = item as SalesItemTypeResponseWithNames;
                return <NullableTextCell value={withNames.section_name} />;
            },
            doc_status: (item) => (
                <Badge variant="secondary">
                    {DOC_STATUS_LABELS[item.doc_status] ?? item.doc_status}
                </Badge>
            ),
            doc_number: (item) => <NullableTextCell value={item.doc_number} />,
            updated_at: (item) => <DateCell iso={item.updated_at} withTime />,
        }),
        [onEdit],
    );

    // ✅ columns — производный, useMemo (гайд п.30.1, п.30.7)
    const columns = useMemo<
        DocumentTableColumn<SalesItemTypeResponseSchema, ColumnId>[]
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
        (item: SalesItemTypeResponseSchema) => (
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

    // ✅ getGroupDate — useCallback, гейтинг внутри getItemTypeGroupDate (п.16)
    const getGroupDate = useCallback(
        (item: SalesItemTypeResponseSchema) =>
            getItemTypeGroupDate(item, sortColumnId),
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