// frontend/src/core/tenants/components/TenantsTable.tsx
import { useCallback, useMemo } from "react";
import { CheckCircle2, XCircle, Copy, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import type { TenantResponseSchema } from "@/api/generated/coolERP.schemas";
import {
    DocumentTable,
    type DocumentTableColumn,
} from "@/lib/reusable/DocumentTable";
import {
    DocumentNameCell,
    NullableTextCell,
} from "@/lib/reusable/cells";
import {
    SORT_FILTER_COLUMNS,
    type ColumnId,
    type TableColumnId,
} from "../tenants.constants";
import type {
    ColumnState,
    ColumnStates,
} from "@/lib/reusable/ColumnHeaderMenu";

interface TenantsTableProps {
    items: TenantResponseSchema[];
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
    onEdit: (item: TenantResponseSchema) => void;
    onCopy: (item: TenantResponseSchema) => void;
    onDelete: (id: string) => void;
    /** ✅ Прокидывается в DocumentTable.emptyState (гайд п.5) */
    emptyState?: React.ReactNode;
}

/** ✅ Визуальные классы колонок — при производном columns (гайд п.30.7). */
const COLUMN_CLASSNAMES: Partial<Record<ColumnId, string>> = {
    name: "overflow-hidden",
    description: "overflow-hidden text-muted-foreground",
    active: "",
};

export const TenantsTable = ({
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
    emptyState,
}: TenantsTableProps) => {
    // ✅ RENDER_BY_ID — useMemo (React Compiler не подключён — гайд п.30.1)
    const RENDER_BY_ID = useMemo<
        Record<ColumnId, (item: TenantResponseSchema) => React.ReactNode>
    >(
        () => ({
            name: (item) => (
                <DocumentNameCell value={item.name} onEdit={() => onEdit(item)} />
            ),
            description: (item) => <NullableTextCell value={item.description} />,
            active: (item) =>
                item.active ? (
                    <span className="inline-flex items-center gap-1 text-xs text-green-600 dark:text-green-400">
                        <CheckCircle2 className="h-4 w-4" /> Активна
                    </span>
                ) : (
                    <span className="inline-flex items-center gap-1 text-xs text-red-500 dark:text-red-400">
                        <XCircle className="h-4 w-4" /> Неактивна
                    </span>
                ),
        }),
        [onEdit],
    );

    // ✅ columns — производный, useMemo (гайд п.30.1, п.30.7)
    const columns = useMemo<
        DocumentTableColumn<TenantResponseSchema, ColumnId>[]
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
        (item: TenantResponseSchema) => (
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

    // ✅ getGroupDate — не нужен (у тенантов нет дат) — гайд п.16
    const getGroupDate = useCallback(() => null, []);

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