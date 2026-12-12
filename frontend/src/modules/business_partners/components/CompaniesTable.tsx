// frontend/src/modules/business_partners/companies/components/CompaniesTable.tsx
import { Lock, Copy, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import type { BpCompanyResponseSchema } from "@/api/generated/coolERP.schemas";
import { DocumentTable, type DocumentTableColumn } from "@/lib/reusable/DocumentTable";
import { SORT_FILTER_COLUMNS } from "../companies.constants";
import type { ColumnState, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import type { useResizableColumns } from "@/components/hooks/useResizableColumns";

interface CompaniesTableProps {
    items: BpCompanyResponseSchema[];
    isFetching: boolean;
    isLoading: boolean;
    widths: ReturnType<typeof useResizableColumns>["widths"];
    handleMouseDown: ReturnType<typeof useResizableColumns>["handleMouseDown"];
    columnStates: ColumnStates;
    handleColumnChange: (id: string, patch: Partial<ColumnState>) => void;
    highlightedId: string | null;
    onEdit: (item: BpCompanyResponseSchema) => void;
    onCopy: (item: BpCompanyResponseSchema) => void;
    onDelete: (id: string) => void;
    sortColumnId: string | null;
}

export const CompaniesTable = ({
    items, isFetching, isLoading, widths, handleMouseDown,
    columnStates, handleColumnChange, highlightedId, onEdit, onCopy, onDelete, sortColumnId,
}: CompaniesTableProps) => {
    const formatDate = (iso: string) => new Date(iso).toLocaleString("ru-RU", { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

    // Обертка для тултипа (чтобы не дублировать код)
    const withTooltip = (content: React.ReactNode, tooltipText: string | null | undefined) => {
        if (!tooltipText || tooltipText === "—") return content;
        return (
            <Tooltip>
                <TooltipTrigger asChild>
                    {content}
                </TooltipTrigger>
                <TooltipContent>
                    <p className="max-w-[300px] break-words">{tooltipText}</p>
                </TooltipContent>
            </Tooltip>
        );
    };

    const columns: DocumentTableColumn<BpCompanyResponseSchema>[] = [
        {
            id: "name",
            className: "overflow-hidden",
            renderCell: (item) => withTooltip(
                <button type="button" onClick={() => onEdit(item)} className="text-left text-link hover:underline font-medium truncate block w-full">
                    {item.is_editing_locked && <Lock className="inline h-3 w-3 mr-1 text-amber-500" />}
                    {item.name}
                </button>,
                item.name
            ),
        },
        {
            id: "inn",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item) => withTooltip(
                <div className="truncate">{item.inn || "—"}</div>,
                item.inn
            )
        },

        // ✅ Раздел
        {
            id: "section_name",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item) => withTooltip(
                <div className="truncate">{(item as any).section_name ?? "—"}</div>,
                (item as any).section_name
            )
        },

        // ✅ Регион
        {
            id: "region_name",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item) => withTooltip(
                <div className="truncate">{(item as any).region_name ?? "—"}</div>,
                (item as any).region_name
            )
        },

        // ✅ Телефон
        {
            id: "phone",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item) => withTooltip(
                <div className="truncate">{item.phone || "—"}</div>,
                item.phone
            )
        },

        { id: "is_customer", renderCell: (item) => item.is_customer ? "Да" : "—" },
        { id: "is_supplier", renderCell: (item) => item.is_supplier ? "Да" : "—" },

        { id: "updated_at", className: "text-xs text-muted-foreground", renderCell: (item) => formatDate(item.updated_at) },
    ];

    const getGroupDate = (item: BpCompanyResponseSchema) => {
        if (sortColumnId === "updated_at") {
            return item.updated_at ? new Date(item.updated_at).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }) : "Без даты";
        }
        return null;
    };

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
                getGroupDate={getGroupDate}
                actions={(item) => (
                    <>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onCopy(item)}>
                                    <Copy className="h-4 w-4" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                                <p>Копировать</p>
                            </TooltipContent>
                        </Tooltip>

                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => onDelete(item.id)}>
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