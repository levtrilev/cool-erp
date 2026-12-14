// frontend/src/core/domains/components/DomainsTable.tsx
import { CheckCircle2, PauseCircle, Copy, Trash2 } from "lucide-react"; // ✅ Добавили Copy
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { DocumentTable, type DocumentTableColumn } from "@/lib/reusable/DocumentTable";
import { SORT_FILTER_COLUMNS } from "../domains.constants";
import type { ColumnState, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import type { useResizableColumns } from "@/components/hooks/useResizableColumns";
import type { DomainResponseSchema } from "@/api/generated/coolERP.schemas";

interface DomainsTableProps {
    items: DomainResponseSchema[];
    isFetching: boolean;
    isLoading: boolean;
    widths: ReturnType<typeof useResizableColumns>["widths"];
    handleMouseDown: ReturnType<typeof useResizableColumns>["handleMouseDown"];
    columnStates: ColumnStates;
    handleColumnChange: (id: string, patch: Partial<ColumnState>) => void;
    highlightedId: string | null;
    onEdit: (item: DomainResponseSchema) => void;
    onCopy: (item: DomainResponseSchema) => void; // ✅ Добавили
    onDelete: (id: string) => void;
}

export const DomainsTable = ({
    items, isFetching, isLoading, widths, handleMouseDown,
    columnStates, handleColumnChange, highlightedId, onEdit, onCopy, onDelete,
}: DomainsTableProps) => {
    const withTooltip = (content: React.ReactNode, tooltipText: string | null | undefined) => {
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

    const columns: DocumentTableColumn<DomainResponseSchema>[] = [
        {
            id: "name",
            className: "overflow-hidden",
            renderCell: (item) => withTooltip(
                <button type="button" onClick={() => onEdit(item)} className="text-left text-link hover:underline font-medium truncate block w-full">
                    {item.name}
                </button>,
                item.name
            ),
        },
        {
            id: "prefix",
            renderCell: (item) => <span className="truncate block">{item.prefix || "—"}</span>,
        },
        {
            id: "is_active",
            renderCell: (item) => item.is_active ? (
                <span className="inline-flex items-center gap-1 text-xs text-green-600 dark:text-green-400">
                    <CheckCircle2 className="h-4 w-4" /> Активен
                </span>
            ) : (
                <span className="inline-flex items-center gap-1 text-xs text-red-500 dark:text-red-400">
                    <PauseCircle className="h-4 w-4" /> Приостановлен
                </span>
            ),
        },
        {
            id: "description",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item) => withTooltip(
                <span className="truncate block">{item.description || "—"}</span>,
                item.description
            ),
        },
        {
            id: "doctypes_count",
            className: "tabular-nums text-left",
            renderCell: (item) => item.doctypes_count || 0,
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
                actions={(item) => (
                    <>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onCopy(item)}>
                                    <Copy className="h-4 w-4" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent><p>Копировать</p></TooltipContent>
                        </Tooltip>

                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => onDelete(item.id)}>
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent><p>Удалить</p></TooltipContent>
                        </Tooltip>
                    </>
                )}
            />
        </TooltipProvider>
    );
};