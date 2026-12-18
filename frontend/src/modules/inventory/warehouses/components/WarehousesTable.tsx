// frontend/src/modules/inventory/warehouses/components/WarehousesTable.tsx
import { useCallback, useMemo } from "react";
import { Trash2, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import type { InvWarehouseResponseSchema } from "@/api/generated/coolERP.schemas";
import {
    DocumentTable,
    type DocumentTableColumn,
} from "@/lib/reusable/DocumentTable/DocumentTable";
import { DocumentNameCell, NullableTextCell, DateCell } from "@/lib/reusable/DocumentTable/cells";
import {
    SORT_FILTER_COLUMNS,
    type ColumnId,
    type TableColumnId,
} from "../warehouses.constants";
import {
    getWarehouseGroupDate,
    type WarehouseResponseWithNames,
} from "../warehouses.utils";
import type { ColumnState, ColumnStates } from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";

interface WarehousesTableProps {
    items: InvWarehouseResponseSchema[];
    isFetching: boolean;
    widths: Record<TableColumnId, number>;
    handleMouseDown: (columnId: TableColumnId, e: React.MouseEvent) => void;
    columnStates: ColumnStates<ColumnId>;
    handleColumnChange: (id: ColumnId, patch: Partial<ColumnState>) => void;
    highlightedId: string | null;
    onEdit: (item: InvWarehouseResponseSchema) => void;
    onCopy: (item: InvWarehouseResponseSchema) => void;
    onDelete: (id: string) => void;
    sortColumnId: ColumnId | null;
    emptyState?: React.ReactNode;
}

const COLUMN_CLASSNAMES: Partial<Record<ColumnId, string>> = {
    name: "overflow-hidden",
    description: "overflow-hidden text-muted-foreground",
    section_name: "overflow-hidden",
    author_name: "overflow-hidden",
    updated_at: "text-xs text-muted-foreground",
};

export const WarehousesTable = ({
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
}: WarehousesTableProps) => {
    const RENDER_BY_ID = useMemo<
        Record<ColumnId, (item: InvWarehouseResponseSchema) => React.ReactNode>
    >(
        () => ({
            name: (item) => (
                <DocumentNameCell
                    value={item.name}
                    isLocked={item.is_editing_locked}
                    onEdit={() => onEdit(item)}
                    fallback="Без названия"
                />
            ),
            description: (item) => (
                <NullableTextCell value={item.description} />
            ),
            section_name: (item) => {
                const withNames = item as WarehouseResponseWithNames;
                return <NullableTextCell value={withNames.section_name} />;
            },
            author_name: (item) => {
                const withNames = item as WarehouseResponseWithNames;
                return <NullableTextCell value={withNames.author_name} />;
            },
            updated_at: (item) => <DateCell iso={item.updated_at} withTime />,
        }),
        [onEdit],
    );

    const columns = useMemo<
        DocumentTableColumn<InvWarehouseResponseSchema, ColumnId>[]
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
        (item: InvWarehouseResponseSchema) => (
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
        (item: InvWarehouseResponseSchema) =>
            getWarehouseGroupDate(item, sortColumnId),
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