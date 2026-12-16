// frontend/src/core/users/components/UsersTable.tsx
import { useCallback, useMemo } from "react";
import { Button } from "@/components/ui/button";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import { Copy, Trash2 } from "lucide-react";
import type { UserResponseSchema } from "@/api/generated/coolERP.schemas";
import {
    DocumentTable,
    type DocumentTableColumn,
} from "@/lib/reusable/DocumentTable";
import { DocumentNameCell, NullableTextCell } from "@/lib/reusable/cells";
import {
    SORT_FILTER_COLUMNS,
    type ColumnId,
    type TableColumnId,
} from "../users.constants";
import type {
    ColumnState,
    ColumnStates,
} from "@/lib/reusable/ColumnHeaderMenu";

interface UsersTableProps {
    items: UserResponseSchema[];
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
    onEdit: (user: UserResponseSchema) => void;
    onCopy: (user: UserResponseSchema) => void;
    onDelete: (id: string) => void;
    /** ✅ Прокидывается в DocumentTable.emptyState (гайд п.5) */
    emptyState?: React.ReactNode;
}

/** ✅ Визуальные классы колонок — при производном columns (гайд п.30.7). */
const COLUMN_CLASSNAMES: Partial<Record<ColumnId, string>> = {
    name: "overflow-hidden",
    email: "overflow-hidden text-muted-foreground",
    tenant_name: "overflow-hidden text-muted-foreground",
    role: "overflow-hidden",
};

/** ✅ Рендер роли с точкой-индикатором */
const renderRole = (user: UserResponseSchema) => {
    let dotColor = "bg-muted-foreground/30";
    let label = "Пользователь";

    if (user.is_superadmin) {
        dotColor = "bg-red-500";
        label = "Суперадмин";
    } else if (user.is_admin) {
        dotColor = "bg-blue-500";
        label = "Администратор";
    }

    return (
        <div className="flex items-center gap-2">
            <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
            <span className="text-sm text-muted-foreground">{label}</span>
        </div>
    );
};

export const UsersTable = ({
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
}: UsersTableProps) => {
    // ✅ RENDER_BY_ID — useMemo (React Compiler не подключён — гайд п.30.1)
    const RENDER_BY_ID = useMemo<
        Record<ColumnId, (user: UserResponseSchema) => React.ReactNode>
    >(
        () => ({
            name: (user) => (
                <DocumentNameCell value={user.name} onEdit={() => onEdit(user)} />
            ),
            email: (user) => <NullableTextCell value={user.email} />,
            tenant_name: (user) => (
                <NullableTextCell value={user.tenant_name} />
            ),
            role: (user) => renderRole(user),
        }),
        [onEdit],
    );

    // ✅ columns — производный, useMemo (гайд п.30.1, п.30.7)
    const columns = useMemo<
        DocumentTableColumn<UserResponseSchema, ColumnId>[]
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
        (user: UserResponseSchema) => (
            <div className="flex items-center gap-1">
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => onCopy(user)}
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
                            className="text-destructive hover:text-destructive hover:bg-destructive/10"
                            onClick={() => onDelete(user.id)}
                        >
                            <Trash2 className="h-4 w-4" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                        <p>Удалить</p>
                    </TooltipContent>
                </Tooltip>
            </div>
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
                // ✅ isLoading не передаётся (гайд п.30.5): Page показывает DocumentListSkeleton
                actions={actions}
                minWidthClass="min-w-[840px]"
                emptyState={emptyState}
            />
        </TooltipProvider>
    );
};