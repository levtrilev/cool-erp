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
} from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";

/**
 * ✅ Один конфиг колонки: метаданные (ColumnDef<TId>) + рендер ячейки.
 * `TId` — union id колонок модуля (например, ColumnId из orders.constants.ts).
 */
export interface DocumentTableColumn<T, TId extends string = string> extends ColumnDef<TId> {
    id: TId;
    renderCell: (item: T) => React.ReactNode;
    /**
     * Классы ячейки. Дефолт — `overflow-hidden`.
     * Для ячеек с поповером/дропдауном используйте `!overflow-visible`
     * (important-модификатор Tailwind), иначе порядок утилит в CSS может
     * перекрыть `overflow-visible`.
     */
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
     * ✅ Опционально (гайд п.30.5): модули с Page-level DocumentListSkeleton
     * могут не передавать — DocumentTable использует `isLoading ?? false`.
     * Модули без Page-level скелетона (справочники) — передают.
     */
    isLoading?: boolean;

    /**
     * Колонка «Действия» не ресайзится: drag-handle рендерится только для `columns`.
     * Ширина `actions` фиксирована конфигом хука (`COLUMNS`).
     */
    actions?: (item: T) => React.ReactNode;
    actionsLabel?: string;

    /**
     * ✅ Опция только для справочников (гайд п.5, вердикт P1-2).
     * Для документов — «название-ссылка» через DocumentNameCell.
     * Доступность: tabIndex=0 + role="button" + Enter/Space (см. onKeyDown ниже).
     *
     * ⚠️ При onRowClick ячейки (кроме actions) не должны содержать интерактивных
     * элементов (кнопок, ссылок): click всплывёт до строки и задвоится с onRowClick.
     * Компонент перехватывает только keydown от вложенных интерактивов
     * (e.target !== e.currentTarget), но не click.
     */
    onRowClick?: (item: T) => void;

    /**
     * Группировка по дате. Передавать ТОЛЬКО когда активная сортировка — по дате,
     * иначе групповые заголовки появятся хаотично по списку.
     * Ответственность страницы. Допустимы оба подхода:
     *   getGroupDate={sortBy === "doc_date" ? groupFn : undefined}
     *   getGroupDate={(item) => getEntityGroupDate(item, sortColumnId)} // гейт внутри
     */
    getGroupDate?: (item: T) => string | null;

    minWidthClass?: string;
    maxHeightClass?: string;
    emptyState?: React.ReactNode;
}

const DEFAULT_MAX_HEIGHT_CLASS = "max-h-[calc(100dvh-350px)]";
const DEFAULT_MIN_HEIGHT_CLASS = "min-h-[340px]";

/**
 * ⚠️ Контракт стабильности для memo: `columns`, `actions`, `getGroupDate`
 * должны быть стабильными ссылками (module-level / useMemo / useCallback
 * на странице), иначе memo и useMemo по groupKeys/computedMinWidth бесполезны.
 */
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
            style={{ width: widths[col.id] ?? 0 }}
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

    // ✅ onRowClick — клавиатурная доступность (вердикт P1-2, фикс P1-bubbling)
    const handleRowKeyDown = (
        e: React.KeyboardEvent<HTMLTableRowElement>,
        item: T,
    ) => {
        if (!onRowClick) return;
        // ✅ Игнорируем keydown, всплывший от вложенных интерактивов
        // (кнопки действий, name-link) — активируется только сама строка
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onRowClick(item);
        }
    };

    return (
        <div className="w-full h-full overflow-x-auto">
            <div className={`h-full overflow-y-auto ${maxHeightClass} ${DEFAULT_MIN_HEIGHT_CLASS} rounded-md border relative flex flex-col`}>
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

                    {/* ✅ TableBody рендерится только при items.length > 0 (и не isLoading) */}
                    {!isLoading && items.length > 0 && (
                        <TableBody className={isFetching ? "opacity-60 transition-opacity" : ""}>
                            {items.map((item, index) => {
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
                                                    style={{ width: widths[col.id] ?? 0 }}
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
                            })}
                        </TableBody>
                    )}
                </Table>

                {/* ✅ Empty-state / Loader — вне TableBody, по центру области под шапкой */}
                {isLoading ? (
                    <div className="flex-1 flex items-center justify-center">
                        <Loader2 className="h-6 w-6 animate-spin" />
                    </div>
                ) : items.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center px-4">
                        {emptyState ?? "Ничего не найдено"}
                    </div>
                ) : null}
            </div>
        </div>
    );
}

/**
 * ✅ memo с сохранением generic-сигнатуры (React Compiler не подключён).
 * Без `as typeof DocumentTableImpl` memo «съест» generic.
 */
export const DocumentTable = memo(DocumentTableImpl) as typeof DocumentTableImpl;