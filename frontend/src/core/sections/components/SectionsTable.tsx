// frontend/src/core/sections/components/SectionsTable.tsx
import { useCallback, useMemo } from "react";
import { Trash2, ShieldCheck, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import type { SectionResponseSchema } from "@/api/generated/coolERP.schemas";
import {
    DocumentTable,
    type DocumentTableColumn,
} from "@/lib/reusable/DocumentTable";
import {
    DocumentNameCell,
    NullableTextCell,
    DateCell,
} from "@/lib/reusable/cells";
import {
    SORT_FILTER_COLUMNS,
    type ColumnId,
    type TableColumnId,
} from "../sections.constants";
import { SECTION_TYPE_LABELS } from "../schemas";
import {
    getSectionGroupDate,
} from "../sections.utils";
import type {
    ColumnState,
    ColumnStates,
} from "@/lib/reusable/ColumnHeaderMenu";

interface SectionsTableProps {
    items: SectionResponseSchema[];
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
    onEdit: (item: SectionResponseSchema) => void;
    onDelete: (id: string) => void;
    onCopy: (item: SectionResponseSchema) => void;
    canManageSections: boolean;
    sortColumnId: ColumnId | null;
    /** ✅ Прокидывается в DocumentTable.emptyState (гайд п.5) */
    emptyState?: React.ReactNode;
}

/** ✅ Визуальные классы колонок — при производном columns (гайд п.30.7). */
const COLUMN_CLASSNAMES: Partial<Record<ColumnId, string>> = {
    name: "overflow-hidden",
    section_type: "",
    tenant_name: "overflow-hidden text-muted-foreground",
    description: "overflow-hidden text-muted-foreground",
    updated_at: "text-xs text-muted-foreground",
};

export const SectionsTable = ({
    items,
    isFetching,
    widths,
    handleMouseDown,
    columnStates,
    handleColumnChange,
    highlightedId,
    onEdit,
    onDelete,
    onCopy,
    canManageSections,
    sortColumnId,
    emptyState,
}: SectionsTableProps) => {
    // ✅ RENDER_BY_ID — useMemo (React Compiler не подключён — гайд п.30.1)
    const RENDER_BY_ID = useMemo<
        Record<ColumnId, (item: SectionResponseSchema) => React.ReactNode>
    >(
        () => ({
            name: (item) => {
                if (item.is_protected || !canManageSections) {
                    return <span className="truncate font-medium">{item.name}</span>;
                }
                return (
                    <DocumentNameCell
                        value={item.name}
                        onEdit={() => onEdit(item)}
                    />
                );
            },
            section_type: (item) => {
                const type = item.section_type;
                let dotColor = "bg-muted-foreground/30";
                const label =
                    item.section_type_label || SECTION_TYPE_LABELS[type] || type;
                if (type === "platform") dotColor = "bg-purple-500";
                else if (type === "tenant_default") dotColor = "bg-blue-500";
                else if (type === "custom") dotColor = "bg-emerald-500";
                return (
                    <div className="flex items-center gap-2">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
                        <span className="text-sm text-muted-foreground truncate">
                            {label}
                        </span>
                    </div>
                );
            },
            tenant_name: (item) => (
                <NullableTextCell value={(item as { tenant_name?: string }).tenant_name} />
            ),
            description: (item) => <NullableTextCell value={item.description} />,
            updated_at: (item) => <DateCell iso={item.updated_at} withTime />,
        }),
        [onEdit, canManageSections],
    );

    // ✅ columns — производный, useMemo (гайд п.30.1, п.30.7)
    const columns = useMemo<
        DocumentTableColumn<SectionResponseSchema, ColumnId>[]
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
        (item: SectionResponseSchema) => (
            <>
                {item.is_protected ? (
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <div className="flex items-center gap-1 text-muted-foreground">
                                <ShieldCheck className="h-4 w-4 text-blue-500" />
                            </div>
                        </TooltipTrigger>
                        <TooltipContent>
                            Защищённый раздел: редактирование запрещено
                        </TooltipContent>
                    </Tooltip>
                ) : canManageSections ? (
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
                            <TooltipContent>Копировать</TooltipContent>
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
                            <TooltipContent>Удалить</TooltipContent>
                        </Tooltip>
                    </>
                ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                )}
            </>
        ),
        [onCopy, onDelete, canManageSections],
    );

    // ✅ getGroupDate — useCallback, гейтинг внутри getSectionGroupDate (п.16)
    const getGroupDate = useCallback(
        (item: SectionResponseSchema) =>
            getSectionGroupDate(item, sortColumnId),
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
                minWidthClass="min-w-[1000px]"
                emptyState={emptyState}
            />
        </TooltipProvider>
    );
};