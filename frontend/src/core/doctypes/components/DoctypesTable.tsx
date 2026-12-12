// frontend/src/core/doctypes/components/DoctypesTable.tsx
import { Copy, Trash2, CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";
import type { DoctypeResponseSchema } from "@/api/generated/coolERP.schemas";
import {
    DocumentTable,
    type DocumentTableColumn,
} from "@/lib/reusable/DocumentTable";
import { SORT_FILTER_COLUMNS } from "../doctypes.constants";
import type { DoctypeResponseWithNames } from "../doctypes.utils";   // ✅
import type { ColumnState, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import type { useResizableColumns } from "@/components/hooks/useResizableColumns";

interface DoctypesTableProps {
    items: DoctypeResponseSchema[];
    isFetching: boolean;
    isLoading: boolean;
    widths: ReturnType<typeof useResizableColumns>["widths"];
    handleMouseDown: ReturnType<typeof useResizableColumns>["handleMouseDown"];
    columnStates: ColumnStates;
    handleColumnChange: (id: string, patch: Partial<ColumnState>) => void;
    highlightedId: string | null;
    onEdit: (item: DoctypeResponseSchema) => void;
    onCopy: (item: DoctypeResponseSchema) => void;
    onDelete: (id: string) => void;
}

export const DoctypesTable = ({
    items, isFetching, isLoading, widths, handleMouseDown,
    columnStates, handleColumnChange, highlightedId, onEdit, onCopy, onDelete,
}: DoctypesTableProps) => {
    const withTooltip = (
        content: React.ReactNode,
        tooltipText: string | null | undefined,
    ) => {
        if (!tooltipText || tooltipText === "—") return content;
        return (
            <Tooltip>
                <TooltipTrigger asChild>{content}</TooltipTrigger>
                <TooltipContent>
                    <p className="max-w-[300px] break-words">{tooltipText}</p>
                </TooltipContent>
            </Tooltip>
        );
    };

    const boolCell = (value: boolean | undefined) =>
        value ? (
            <CheckCircle2 className="h-4 w-4 text-green-600" />
        ) : (
            <XCircle className="h-4 w-4 text-muted-foreground" />
        );

    const columns: DocumentTableColumn<DoctypeResponseSchema>[] = [
        {
            id: "doctype",
            className: "overflow-hidden",
            renderCell: (item) =>
                withTooltip(
                    <button
                        type="button"
                        onClick={() => onEdit(item)}
                        className="text-left text-link hover:underline font-medium truncate block w-full"
                    >
                        {item.doctype}
                    </button>,
                    item.doctype,
                ),
        },
        {
            id: "doctype_name",
            className: "overflow-hidden",
            renderCell: (item) =>
                withTooltip(
                    <div className="truncate">{item.doctype_name}</div>,
                    item.doctype_name,
                ),
        },
        {
            id: "domain_name",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item) => {
                // ✅ Тип-расширение вместо inline-каста
                const domainName = (item as DoctypeResponseWithNames).domain_name;
                return withTooltip(
                    <div className="truncate">{domainName || "—"}</div>,
                    domainName,
                );
            },
        },
        { id: "is_active", renderCell: (item) => boolCell(item.is_active) },
        { id: "apply_or_tags", renderCell: (item) => boolCell(item.apply_or_tags) },
        { id: "apply_and_tags", renderCell: (item) => boolCell(item.apply_and_tags) },
        {
            id: "tenants",
            renderCell: (item) => (
                <span className="text-xs text-muted-foreground tabular-nums">
                    {item.tenant_ids?.length || 0} орг.
                </span>
            ),
        },
    ];

    return (
        <TooltipProvider delayDuration={300}>
            <DocumentTable
                items={items}
                columns={columns}
                columnDefs={SORT_FILTER_COLUMNS}
                widths={widths}
                handleMouseDown={handleMouseDown}
                columnStates={columnStates}
                handleColumnChange={handleColumnChange}
                highlightedId={highlightedId}
                isFetching={isFetching}
                isLoading={isLoading}
                // ✅ w-full убран — DocumentTable сам растягивается
                minWidthClass="min-w-[1100px]"
                actions={(item) => (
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
                )}
            />
        </TooltipProvider>
    );
};