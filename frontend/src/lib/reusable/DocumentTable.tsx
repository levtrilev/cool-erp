// frontend/src/lib/reusable/DocumentTable.tsx
import React, { memo, useMemo } from "react";
import { Loader2 } from "lucide-react";
import {
    Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
    ColumnHeaderMenu,
    type ColumnState,
    type ColumnStates,
    type ColumnDef,
} from "@/lib/reusable/ColumnHeaderMenu";

/**
 * ✅ Один конфиг колонки: метаданные (ColumnDef<TId>) + рендер ячейки.
 * `TId` — union id колонок модуля (например, ColumnId из orders.constants.ts).
 */
export interface DocumentTableColumn<T, TId extends string = string> extends ColumnDef<TId> {
    id: TId;
    renderCell: (item: T) => React.ReactNode;
    className?: string;
}

export interface DocumentTableProps<T, TId extends string = string> {
    items: T[];
    columns: DocumentTableColumn<T, TId>[];
    widths: Record<TId | "actions", number>;
    handleMouseDown: (columnId: TId | "actions", e: React.MouseEvent) => void;
    columnStates: ColumnStates<TId>;
    handleColumnChange: (id: TId, patch: Partial<ColumnState>) => void;
    highlightedId: string | null;
    isFetching: boolean;
    /**
     * ✅ Опционально (гайд п.30.5): модули с Page-level DocumentSkeleton
     * могут не передавать — DocumentTable использует `isLoading ?? false`.
     * Модули без Page-level скелетона (справочники) — передают.
     */
    isLoading?: boolean;

    actions?: (item: T) => React.ReactNode;
    actionsLabel?: string;

    /**
     * ✅ Опция только для справочников (гайд п.5, вердикт P1-2).
     * Для документов — «название-ссылка» через DocumentNameCell.
     * Доступность: tabIndex=0 + role="button" + Enter/Space (см. onKeyDown ниже).
     */
    onRowClick?: (item: T) => void;
    getGroupDate?: (item: T) => string | null;

    minWidthClass?: string;
    maxHeightClass?: string;
    emptyState?: React.ReactNode;
}

const DEFAULT_MAX_HEIGHT_CLASS = "max-h-[calc(100dvh-353px)]";
const DEFAULT_MIN_HEIGHT_CLASS = "min-h-[340px]";

function DocumentTableImpl<T extends { id: string }, TId extends string = string>({
    items,
    columns,
    widths,
    handleMouseDown,
    columnStates,
    handleColumnChange,
    highlightedId,
    isFetching,
    isLoading = false, // ✅ дефолт — false
    actions,
    actionsLabel = "Действия",
    onRowClick,
    getGroupDate,
    minWidthClass,
    maxHeightClass = DEFAULT_MAX_HEIGHT_CLASS,
    emptyState,
}: DocumentTableProps<T, TId>) {
    const totalColSpan = columns.length + (actions ? 1 : 0);

    // ✅ minWidth из сумм ширин, если класс не передан
    const computedMinWidth: number = useMemo(() => {
        const colsWidth = columns.reduce((sum, c) => sum + (widths[c.id] ?? 0), 0);
        return colsWidth + (actions ? (widths.actions ?? 0) : 0);
    }, [columns, widths, actions]);

    // ✅ Групповые ключи — один раз на смену items (не 2× на строку)
    const groupKeys = useMemo(() => {
        if (!getGroupDate) return null;
        return items.map((item) => getGroupDate(item));
    }, [items, getGroupDate]);

    // ✅ col передаётся из columns.map — он всегда есть; мёртвая ветка `if (!col) return null` убрана
    const renderSortableHeader = (col: DocumentTableColumn<T, TId>) => (
        <TableHead
            key={col.id}
            style={{ width: widths[col.id] }}
            className="relative h-10"
        >
            <ColumnHeaderMenu
                column={col}
                state={columnStates[col.id]}
                onChange={handleColumnChange}
            />
            <div
                className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-primary/20"
                onMouseDown={(e) => handleMouseDown(col.id, e)}
            />
        </TableHead>
    );

    // ✅ onRowClick — клавиатурная доступность (вердикт P1-2)
    const handleRowKeyDown = (
        e: React.KeyboardEvent<HTMLTableRowElement>,
        item: T,
    ) => {
        if (!onRowClick) return;
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onRowClick(item);
        }
    };

    return (
        <div className="w-full h-full overflow-x-auto">
            <div className={`h-full overflow-y-auto ${maxHeightClass} ${DEFAULT_MIN_HEIGHT_CLASS} rounded-md border relative`}>
                <Table
                    className={`w-full table-fixed ${minWidthClass ?? ""}`}
                    style={{
                        borderCollapse: "separate",
                        borderSpacing: 0,
                        minWidth: minWidthClass ? undefined : computedMinWidth,
                    }}
                >
                    {/* ✅ z-20 осознанно: групповые строки z-10 (Правило №14) */}
                    <TableHeader className="sticky top-0 bg-background z-20 shadow-sm h-10">
                        <TableRow className="hover:bg-transparent">
                            {columns.map((col) => renderSortableHeader(col))}
                            {actions && (
                                <TableHead style={{ width: widths.actions }} className="relative h-10">
                                    {actionsLabel}
                                </TableHead>
                            )}
                        </TableRow>
                    </TableHeader>

                    <TableBody className={isFetching && !isLoading ? "opacity-60 transition-opacity" : ""}>
                        {isLoading ? (
                            <TableRow>
                                <TableCell colSpan={totalColSpan} className="h-40 text-center">
                                    <Loader2 className="mx-auto h-6 w-6 animate-spin" />
                                </TableCell>
                            </TableRow>
                        ) : items.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={totalColSpan} className="h-24 text-center text-muted-foreground">
                                    {emptyState ?? "Ничего не найдено"}
                                </TableCell>
                            </TableRow>
                        ) : (
                            items.map((item, index) => {
                                const currentGroupDate = groupKeys ? groupKeys[index] : null;
                                const prevGroupDate = groupKeys && index > 0 ? groupKeys[index - 1] : null;
                                const showDateHeader =
                                    currentGroupDate !== null && currentGroupDate !== prevGroupDate;

                                return (
                                    <React.Fragment key={item.id}>
                                        {showDateHeader && (
                                            <TableRow className="bg-muted hover:bg-muted border-y sticky top-10 z-10 shadow-sm">
                                                <TableCell
                                                    colSpan={totalColSpan}
                                                    className="py-2 px-4 font-semibold text-muted-foreground text-xs uppercase tracking-wider"
                                                >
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
                                            onKeyDown={
                                                onRowClick
                                                    ? (e) => handleRowKeyDown(e, item)
                                                    : undefined
                                            }
                                            tabIndex={onRowClick ? 0 : undefined}
                                            role={onRowClick ? "button" : undefined}
                                            style={onRowClick ? { cursor: "pointer" } : undefined}
                                        >
                                            {columns.map((col) => (
                                                <TableCell
                                                    key={col.id}
                                                    style={{ width: widths[col.id] }}
                                                    className={`py-1 align-top overflow-hidden ${col.className ?? ""}`}
                                                >
                                                    {col.renderCell(item)}
                                                </TableCell>
                                            ))}
                                            {actions && (
                                                <TableCell
                                                    style={{ width: widths.actions }}
                                                    className="py-1 align-top"
                                                    onClick={(e: React.MouseEvent<HTMLTableCellElement>) =>
                                                        e.stopPropagation()
                                                    }
                                                >
                                                    <div className="flex gap-1">{actions(item)}</div>
                                                </TableCell>
                                            )}
                                        </TableRow>
                                    </React.Fragment>
                                );
                            })
                        )}
                    </TableBody>
                </Table>
            </div>
        </div>
    );
}

/**
 * ✅ memo с сохранением generic-сигнатуры (React Compiler не подключён).
 * Без `as typeof DocumentTableImpl` memo «съест» generic.
 */
export const DocumentTable = memo(DocumentTableImpl) as typeof DocumentTableImpl;