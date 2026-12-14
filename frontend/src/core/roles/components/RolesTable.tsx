// frontend/src/core/roles/components/RolesTable.tsx
import { Copy, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import type { RoleResponseSchema } from "@/api/generated/coolERP.schemas";
import { DocumentTable, type DocumentTableColumn } from "@/lib/reusable/DocumentTable";
import { SORT_FILTER_COLUMNS } from "../roles.constants";
import type { ColumnState, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import type { useResizableColumns } from "@/components/hooks/useResizableColumns";

interface RolesTableProps {
    items: RoleResponseSchema[];
    isFetching: boolean;
    isLoading: boolean;
    widths: ReturnType<typeof useResizableColumns>["widths"];
    handleMouseDown: ReturnType<typeof useResizableColumns>["handleMouseDown"];
    columnStates: ColumnStates;
    handleColumnChange: (id: string, patch: Partial<ColumnState>) => void;
    highlightedId: string | null;
    onEdit: (role: RoleResponseSchema) => void;
    onCopy: (role: RoleResponseSchema) => void;
    onDelete: (id: string) => void;
}

export const RolesTable = ({
    items, isFetching, isLoading, widths, handleMouseDown,
    columnStates, handleColumnChange, highlightedId, onEdit, onCopy, onDelete,
}: RolesTableProps) => {

    const columns: DocumentTableColumn<RoleResponseSchema>[] = [
        {
            id: "name",
            className: "overflow-hidden",
            renderCell: (item) => (
                <button
                    type="button"
                    onClick={() => onEdit(item)}
                    className="block w-full text-left text-link hover:text-link-hover focus:ring-link hover:underline cursor-pointer font-medium truncate"
                >
                    {item.name}
                </button>
            ),
        },
        {
            id: "description",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item) => (
                <div title={item.description || undefined} className="block w-full truncate">
                    {item.description || "—"}
                </div>
            ),
        },
        {
            id: "sections",
            className: "overflow-hidden",
            renderCell: (item) => (
                <div className="flex flex-wrap gap-1">
                    {item.section_names && item.section_names.length > 0 ? (
                        item.section_names.map((name, idx) => (
                            <Badge key={idx} variant="secondary" className="text-xs truncate max-w-[140px]">
                                {name}
                            </Badge>
                        ))
                    ) : (
                        <span className="text-muted-foreground text-xs">Не назначены</span>
                    )}
                </div>
            ),
        },
        {
            id: "users",
            className: "overflow-hidden",
            renderCell: (item) => (
                <div className="flex flex-wrap gap-1">
                    {item.user_names && item.user_names.length > 0 ? (
                        item.user_names.map((name, idx) => (
                            <Badge key={idx} variant="secondary" className="text-xs truncate max-w-[140px]">
                                {name}
                            </Badge>
                        ))
                    ) : (
                        <span className="text-muted-foreground text-xs">Не назначены</span>
                    )}
                </div>
            ),
        },
    ];

    return (
        // ✅ ОБЯЗАТЕЛЬНО: оборачиваем в TooltipProvider, иначе Tooltip падает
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
                minWidthClass="min-w-[1100px]"
                actions={(item) => (
                    <>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onCopy(item)}>
                                    <Copy className="h-4 w-4" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                                <p>Копировать роль</p>
                            </TooltipContent>
                        </Tooltip>

                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                                    onClick={() => onDelete(item.id)}
                                >
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                                <p>Удалить роль</p>
                            </TooltipContent>
                        </Tooltip>
                    </>
                )}
            />
        </TooltipProvider>
    );
};