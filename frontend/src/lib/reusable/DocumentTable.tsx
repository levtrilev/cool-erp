// frontend/src/lib/reusable/DocumentTable.tsx
import React from "react";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import {
    ColumnHeaderMenu,
    type ColumnState,
    type ColumnStates,
    type ColumnDef,
} from "@/lib/reusable/ColumnHeaderMenu";
import type { useResizableColumns } from "@/components/hooks/useResizableColumns";

export interface DocumentTableColumn<T> {
    id: string;
    renderCell: (item: T) => React.ReactNode;
    className?: string;
}

export interface DocumentTableProps<T> {
    items: T[];
    columns: DocumentTableColumn<T>[];
    columnDefs: ColumnDef[];
    widths: ReturnType<typeof useResizableColumns>["widths"];
    handleMouseDown: ReturnType<typeof useResizableColumns>["handleMouseDown"];
    columnStates: ColumnStates;
    handleColumnChange: (id: string, patch: Partial<ColumnState>) => void;
    highlightedId: string | null;
    isFetching: boolean;
    isLoading: boolean;

    actions?: (item: T) => React.ReactNode;
    actionsLabel?: string;

    onRowClick?: (item: T) => void;
    getGroupDate?: (item: T) => string | null;

    minWidthClass?: string;
}

export function DocumentTable<T extends { id: string }>({
    items,
    columns,
    columnDefs,
    widths,
    handleMouseDown,
    columnStates,
    handleColumnChange,
    highlightedId,
    isFetching,
    isLoading,
    actions,
    actionsLabel = "Действия",
    onRowClick,
    getGroupDate,
    minWidthClass = "min-w-[1000px]",
}: DocumentTableProps<T>) {
    const renderSortableHeader = (columnId: string) => {
        const col = columnDefs.find((c) => c.id === columnId);
        if (!col) return null;

        return (
            <TableHead
                key={columnId}
                style={{ width: widths[columnId as keyof typeof widths] }}
                className="relative"
            >
                <ColumnHeaderMenu
                    column={col}
                    state={columnStates[columnId]}
                    onChange={handleColumnChange}
                />
                <div
                    className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-primary/20"
                    onMouseDown={(e) => handleMouseDown(columnId, e)}
                />
            </TableHead>
        );
    };

    const totalColSpan = columns.length + (actions ? 1 : 0);

    return (
        <div className="w-full h-full overflow-x-auto">
            <div className="h-full overflow-y-auto max-h-[calc(100dvh-353px)] min-h-[340px] rounded-md border relative">
                <Table
                    className={`w-full table-fixed ${minWidthClass}`}
                    style={{ borderCollapse: "separate", borderSpacing: 0 }}
                >
                    <TableHeader className="sticky top-0 bg-background z-20 shadow-sm h-[37px]">
                        <TableRow className="hover:bg-transparent">
                            {columns.map((col) => renderSortableHeader(col.id))}
                            {actions && (
                                <TableHead
                                    style={{ width: widths.actions }}
                                    className="relative"
                                >
                                    {actionsLabel}
                                </TableHead>
                            )}
                        </TableRow>
                    </TableHeader>
                    <TableBody className={isFetching && !isLoading ? "opacity-60 transition-opacity" : ""}>
                        {items.map((item, index, array) => {
                            const currentGroupDate = getGroupDate ? getGroupDate(item) : null;
                            const prevGroupDate = index > 0 && getGroupDate ? getGroupDate(array[index - 1]) : null;
                            const showDateHeader = currentGroupDate !== null && currentGroupDate !== prevGroupDate;

                            return (
                                <React.Fragment key={item.id}>
                                    {showDateHeader && (
                                        <TableRow className="bg-muted hover:bg-muted border-y sticky top-[37px] z-10 shadow-sm">
                                            <TableCell colSpan={totalColSpan} className="py-2 px-4 font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                                                {currentGroupDate}
                                            </TableCell>
                                        </TableRow>
                                    )}

                                    <TableRow
                                        className={
                                            highlightedId === item.id
                                                ? "bg-yellow-100 dark:bg-yellow-900/30 transition-colors duration-300"
                                                : ""
                                        }
                                        onClick={onRowClick ? () => onRowClick(item) : undefined}
                                        style={onRowClick ? { cursor: "pointer" } : undefined}
                                    >
                                        {columns.map((col) => (
                                            <TableCell
                                                key={col.id}
                                                style={{ width: widths[col.id as keyof typeof widths] }}
                                                className={`py-1 align-top ${col.className ?? ""}`}
                                            >
                                                {col.renderCell(item)}
                                            </TableCell>
                                        ))}
                                        {actions && (
                                            <TableCell
                                                style={{ width: widths.actions }}
                                                className="py-1 align-top"
                                            >
                                                <div className="flex gap-1">
                                                    {actions(item)}
                                                </div>
                                            </TableCell>
                                        )}
                                    </TableRow>
                                </React.Fragment>
                            );
                        })}
                    </TableBody>
                </Table>
            </div>
        </div>
    );
}