// frontend/src/core/roles/components/RolesTable.tsx
import { useCallback, useMemo } from "react";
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
import {
    DocumentTable,
    type DocumentTableColumn,
} from "@/lib/reusable/DocumentTable";
import {
    SORT_FILTER_COLUMNS,
    type ColumnId,
    type TableColumnId,
} from "../roles.constants";
import type {
    ColumnState,
    ColumnStates,
} from "@/lib/reusable/ColumnHeaderMenu";

interface RolesTableProps {
    items: RoleResponseSchema[];
    isFetching: boolean;
    widths: Record<TableColumnId, number>;
    handleMouseDown: (columnId: TableColumnId, e: React.MouseEvent) => void;
    columnStates: ColumnStates<ColumnId>;
    handleColumnChange: (id: ColumnId, patch: Partial<ColumnState>) => void;
    highlightedId: string | null;
    onEdit: (role: RoleResponseSchema) => void;
    onCopy: (role: RoleResponseSchema) => void;
    onDelete: (id: string) => void;
    emptyState?: React.ReactNode;
}

const COLUMN_CLASSNAMES: Partial<Record<ColumnId, string>> = {
    name: "overflow-hidden",
    description: "overflow-hidden text-muted-foreground",
    sections: "overflow-hidden",
    users: "overflow-hidden",
};

export const RolesTable = ({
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
}: RolesTableProps) => {
    const RENDER_BY_ID = useMemo<
        Record<ColumnId, (item: RoleResponseSchema) => React.ReactNode>
    >(
        () => ({
            name: (item) => (
                <button
                    type="button"
                    onClick={() => onEdit(item)}
                    className="block w-full text-left text-link hover:text-link-hover focus:ring-link hover:underline cursor-pointer font-medium truncate"
                >
                    {item.name}
                </button>
            ),
            description: (item) => (
                <div
                    title={item.description || undefined}
                    className="block w-full truncate"
                >
                    {item.description || "—"}
                </div>
            ),
            sections: (item) => (
                <div className="flex flex-wrap gap-1">
                    {item.section_names && item.section_names.length > 0 ? (
                        item.section_names.map((name, idx) => (
                            <Badge
                                key={idx}
                                variant="secondary"
                                className="text-xs truncate max-w-[140px]"
                            >
                                {name}
                            </Badge>
                        ))
                    ) : (
                        <span className="text-muted-foreground text-xs">
                            Не назначены
                        </span>
                    )}
                </div>
            ),
            users: (item) => (
                <div className="flex flex-wrap gap-1">
                    {item.user_names && item.user_names.length > 0 ? (
                        item.user_names.map((name, idx) => (
                            <Badge
                                key={idx}
                                variant="secondary"
                                className="text-xs truncate max-w-[140px]"
                            >
                                {name}
                            </Badge>
                        ))
                    ) : (
                        <span className="text-muted-foreground text-xs">
                            Не назначены
                        </span>
                    )}
                </div>
            ),
        }),
        [onEdit],
    );

    const columns = useMemo<
        DocumentTableColumn<RoleResponseSchema, ColumnId>[]
    >(
        () =>
            SORT_FILTER_COLUMNS.map((def) => ({
                ...def,
                className: COLUMN_CLASSNAMES[def.id],
                renderCell: RENDER_BY_ID[def.id],
            })),
        [RENDER_BY_ID],
    );

    const actions = useCallback(
        (item: RoleResponseSchema) => (
            <>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => onCopy(item)}
                        >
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
                actions={actions}
                minWidthClass="min-w-[1100px]"
                emptyState={emptyState}
            />
        </TooltipProvider>
    );
};