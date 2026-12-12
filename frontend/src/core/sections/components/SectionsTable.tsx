// frontend/src/core/sections/components/SectionsTable.tsx
import { Trash2, ShieldCheck, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { SectionResponseSchema } from "@/api/generated/coolERP.schemas";
import { DocumentTable, type DocumentTableColumn } from "@/lib/reusable/DocumentTable";
import { SORT_FILTER_COLUMNS } from "../sections.constants";
import { SECTION_TYPE_LABELS } from "../schemas";
import type { ColumnState, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import type { useResizableColumns } from "@/components/hooks/useResizableColumns";

interface SectionsTableProps {
    items: SectionResponseSchema[];
    isFetching: boolean;
    isLoading: boolean;
    widths: ReturnType<typeof useResizableColumns>["widths"];
    handleMouseDown: ReturnType<typeof useResizableColumns>["handleMouseDown"];
    columnStates: ColumnStates;
    handleColumnChange: (id: string, patch: Partial<ColumnState>) => void;
    highlightedId: string | null;
    onEdit: (item: SectionResponseSchema) => void;
    onDelete: (id: string) => void;
    onCopy: (item: SectionResponseSchema) => void;
    canManageSections: boolean;
    sortColumnId: string | null;
}

export const SectionsTable = ({
    items, isFetching, isLoading, widths, handleMouseDown,
    columnStates, handleColumnChange, highlightedId, onEdit, onDelete, onCopy, canManageSections, sortColumnId,
}: SectionsTableProps) => {
    const formatDate = (iso: string | null | undefined) => {
        if (!iso) return "—";
        return new Date(iso).toLocaleString("ru-RU", { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    };

    const columns: DocumentTableColumn<SectionResponseSchema>[] = [
        {
            id: "name",
            className: "overflow-hidden",
            renderCell: (item) => (
                <div className="truncate font-medium">
                    {item.is_protected || !canManageSections ? (
                        item.name
                    ) : (
                        <button type="button" onClick={() => onEdit(item)} className="text-left text-link hover:underline truncate block w-full">
                            {item.name}
                        </button>
                    )}
                </div>
            ),
        },
        {
            id: "section_type",
            renderCell: (item) => {
                const type = item.section_type;
                let dotColor = "bg-muted-foreground/30"; // По умолчанию (custom)
                let label = item.section_type_label || SECTION_TYPE_LABELS[type] || type;

                if (type === "platform") {
                    dotColor = "bg-purple-500"; // Платформенный — фиолетовый
                } else if (type === "tenant_default") {
                    dotColor = "bg-blue-500"; // Общий для организации — синий
                } else if (type === "custom") {
                    dotColor = "bg-emerald-500"; // Произвольный — зеленый
                }

                return (
                    <div className="flex items-center gap-2">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
                        <span className="text-sm text-muted-foreground truncate">{label}</span>
                    </div>
                );
            },
        },
        {
            id: "tenant_name",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item) => <div className="truncate">{(item as any).tenant_name ?? "—"}</div>,
        },
        {
            id: "description",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (item) => <div className="truncate">{item.description ?? "—"}</div>,
        },
        { id: "updated_at", className: "text-xs text-muted-foreground", renderCell: (item) => formatDate(item.updated_at) },
    ];

    const getGroupDate = (item: SectionResponseSchema) => {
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
                minWidthClass="min-w-[1000px]"
                actions={(item) => (
                    <>
                        {item.is_protected ? (
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <div className="flex items-center gap-1 text-muted-foreground">
                                        <ShieldCheck className="h-4 w-4 text-blue-500" />
                                    </div>
                                </TooltipTrigger>
                                <TooltipContent>Защищённый раздел: редактирование запрещено</TooltipContent>
                            </Tooltip>
                        ) : canManageSections ? (
                            <>
                                {/* ✅ Кнопка копирования */}
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onCopy(item)}>
                                            <Copy className="h-4 w-4" />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent>Копировать</TooltipContent>
                                </Tooltip>
                                {/* ✅ Кнопка удаления */}
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => onDelete(item.id)}>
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
                )}
            />
        </TooltipProvider>
    );
};