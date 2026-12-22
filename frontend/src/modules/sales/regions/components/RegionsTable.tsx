// frontend/src/modules/sales/regions/components/RegionsTable.tsx
import { useCallback, useMemo } from "react";
import { Copy, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import type { SalesRegionResponseSchema } from "@/api/generated/coolERP.schemas";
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
} from "../regions.constants";
import {
    getRegionGroupDate,
} from "../regions.utils";
import type {
    ColumnState,
    ColumnStates,
} from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";

interface RegionsTableProps {
    items: SalesRegionResponseSchema[];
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
    onEdit: (item: SalesRegionResponseSchema) => void;
    onCopy: (item: SalesRegionResponseSchema) => void;
    onDelete: (id: string) => void;
    sortColumnId: ColumnId | null;
    /** ✅ Прокидывается в DocumentTable.emptyState (гайд п.5) */
    emptyState?: React.ReactNode;
}

/** ✅ Визуальные классы колонок — при производном columns (гайд п.30.7). */
const COLUMN_CLASSNAMES: Partial<Record<ColumnId, string>> = {
    name: "overflow-hidden",
    capital: "overflow-hidden text-muted-foreground",
    code: "overflow-hidden text-muted-foreground",
    area: "overflow-hidden text-muted-foreground",
    updated_at: "text-xs text-muted-foreground",
};

export const RegionsTable = ({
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
}: RegionsTableProps) => {
    // ✅ RENDER_BY_ID — useMemo (React Compiler не подключён — гайд п.30.1)
    const RENDER_BY_ID = useMemo<
        Record<ColumnId, (item: SalesRegionResponseSchema) => React.ReactNode>
    >(
        () => ({
            name: (item) => (
                <DocumentNameCell
                    value={item.name}
                    isLocked={item.is_editing_locked}
                    onEdit={() => onEdit(item)}
                />
            ),
            capital: (item) => <NullableTextCell value={item.capital} />,
            code: (item) => <NullableTextCell value={item.code} />,
            area: (item) => <NullableTextCell value={item.area} />,
            updated_at: (item) => (
                <DateCell iso={item.updated_at} withTime />
            ),
        }),
        [onEdit],
    );

    // ✅ columns — производный, useMemo (гайд п.30.1, п.30.7)
    const columns = useMemo<
        DocumentTableColumn<SalesRegionResponseSchema, ColumnId>[]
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
        (item: SalesRegionResponseSchema) => (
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

    // ✅ getGroupDate — useCallback, гейтинг внутри getRegionGroupDate (п.16)
    const getGroupDate = useCallback(
        (item: SalesRegionResponseSchema) =>
            getRegionGroupDate(item, sortColumnId),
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
                minWidthClass="min-w-[900px]"
                emptyState={emptyState}
            />
        </TooltipProvider>
    );
};