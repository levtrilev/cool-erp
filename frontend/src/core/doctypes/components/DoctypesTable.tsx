// frontend/src/core/doctypes/components/DoctypesTable.tsx
import { useCallback, useMemo } from "react";
import { Copy, Trash2, CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import type { DoctypeResponseSchema } from "@/api/generated/coolERP.schemas";
import {
    DocumentTable,
    type DocumentTableColumn,
} from "@/lib/reusable/DocumentTable";
import { DocumentNameCell, NullableTextCell } from "@/lib/reusable/cells";
import {
    SORT_FILTER_COLUMNS,
    type ColumnId,
    type TableColumnId,
} from "../doctypes.constants";
import type { DoctypeResponseWithNames } from "../doctypes.utils";
import type {
    ColumnState,
    ColumnStates,
} from "@/lib/reusable/ColumnHeaderMenu";

interface DoctypesTableProps {
    items: DoctypeResponseSchema[];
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
    onEdit: (item: DoctypeResponseSchema) => void;
    onCopy: (item: DoctypeResponseSchema) => void;
    onDelete: (id: string) => void;
    /** ✅ Прокидывается в DocumentTable.emptyState (гайд п.5) */
    emptyState?: React.ReactNode;
}

/** ✅ Визуальные классы колонок — при производном columns (гайд п.30.7). */
const COLUMN_CLASSNAMES: Partial<Record<ColumnId, string>> = {
    doctype: "overflow-hidden",
    doctype_name: "overflow-hidden",
    domain_name: "overflow-hidden text-muted-foreground",
    is_active: "",
    apply_or_tags: "",
    apply_and_tags: "",
    tenants: "",
};

const boolCell = (value: boolean | undefined) =>
    value ? (
        <CheckCircle2 className="h-4 w-4 text-green-600" />
    ) : (
        <XCircle className="h-4 w-4 text-muted-foreground" />
    );

export const DoctypesTable = ({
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
}: DoctypesTableProps) => {
    // ✅ RENDER_BY_ID — useMemo (React Compiler не подключён — гайд п.30.1)
    const RENDER_BY_ID = useMemo<
        Record<ColumnId, (item: DoctypeResponseSchema) => React.ReactNode>
    >(
        () => ({
            doctype: (item) => (
                <DocumentNameCell value={item.doctype} onEdit={() => onEdit(item)} />
            ),
            doctype_name: (item) => <NullableTextCell value={item.doctype_name} />,
            domain_name: (item) => {
                const domainName = (item as DoctypeResponseWithNames).domain_name;
                return <NullableTextCell value={domainName} />;
            },
            is_active: (item) => boolCell(item.is_active),
            apply_or_tags: (item) => boolCell(item.apply_or_tags),
            apply_and_tags: (item) => boolCell(item.apply_and_tags),
            tenants: (item) => (
                <span className="text-xs text-muted-foreground tabular-nums">
                    {item.tenant_ids?.length || 0} орг.
                </span>
            ),
        }),
        [onEdit],
    );

    // ✅ columns — производный, useMemo (гайд п.30.1, п.30.7)
    const columns = useMemo<
        DocumentTableColumn<DoctypeResponseSchema, ColumnId>[]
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
        (item: DoctypeResponseSchema) => (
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
                actions={actions}
                minWidthClass="min-w-[1100px]"
                emptyState={emptyState}
            />
        </TooltipProvider>
    );
};