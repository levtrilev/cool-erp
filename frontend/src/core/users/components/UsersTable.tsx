// frontend/src/core/users/components/UsersTable.tsx

import React from "react";
import { Button } from "@/components/ui/button";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import { Copy, Trash2 } from "lucide-react";
import type { UserResponseSchema } from "@/api/generated/coolERP.schemas";
import { DocumentTable, type DocumentTableColumn } from "@/lib/reusable/DocumentTable";
import { USERS_SORT_FILTER_COLUMNS } from "../users.constants";
import type { ColumnState, ColumnStates } from "@/lib/reusable/ColumnHeaderMenu";
import type { useResizableColumns } from "@/components/hooks/useResizableColumns";

interface UsersTableProps {
    items: UserResponseSchema[];
    isFetching: boolean;
    isLoading: boolean;
    highlightedId: string | null;
    onEdit: (user: UserResponseSchema) => void;
    onCopy: (user: UserResponseSchema) => void;
    onDeleteRequest: (userId: string) => void;
    widths: ReturnType<typeof useResizableColumns>["widths"];
    handleMouseDown: ReturnType<typeof useResizableColumns>["handleMouseDown"];
    columnStates: ColumnStates;
    handleColumnChange: (id: string, patch: Partial<ColumnState>) => void;
}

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

/** ✅ Рендер роли с точкой-индикатором */
const renderRole = (user: UserResponseSchema) => {
    let dotColor = "bg-muted-foreground/30";
    let label = "Пользователь";

    if (user.is_superadmin) {
        dotColor = "bg-red-500"; // Суперадмин - красный
        label = "Суперадмин";
    } else if (user.is_admin) {
        dotColor = "bg-blue-500"; // Админ - синий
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
    isLoading,
    highlightedId,
    onEdit,
    onCopy,
    onDeleteRequest,
    widths,
    handleMouseDown,
    columnStates,
    handleColumnChange,
}: UsersTableProps) => {
    const columns: DocumentTableColumn<UserResponseSchema>[] = [
        {
            id: "name",
            className: "overflow-hidden",
            renderCell: (user) => (
                <div className="flex items-center w-full min-w-0">
                    {withTooltip(
                        <button
                            type="button"
                            onClick={() => onEdit(user)}
                            className="text-link hover:text-link-hover hover:underline underline-offset-2 font-medium cursor-pointer truncate text-left w-full focus:outline-none"
                        >
                            {user.name}
                        </button>,
                        user.name
                    )}
                </div>
            ),
        },
        {
            id: "email",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (user) => (
                <div className="flex items-center w-full min-w-0">
                    {withTooltip(
                        <div className="truncate w-full">{user.email}</div>,
                        user.email
                    )}
                </div>
            ),
        },
        {
            id: "tenant_name",
            className: "overflow-hidden text-muted-foreground",
            renderCell: (user) => (
                <div className="flex items-center w-full min-w-0">
                    {withTooltip(
                        <div className="truncate w-full">{user.tenant_name ?? "—"}</div>,
                        user.tenant_name
                    )}
                </div>
            ),
        },
        {
            id: "role",
            className: "overflow-hidden",
            renderCell: (user) => (
                <div className="flex items-center w-full min-w-0">
                    {renderRole(user)}
                </div>
            ),
        },
    ];

    return (
        <TooltipProvider delayDuration={300}>
            <DocumentTable
                items={items}
                columns={columns}
                columnDefs={USERS_SORT_FILTER_COLUMNS}
                widths={widths}
                handleMouseDown={handleMouseDown}
                columnStates={columnStates}
                handleColumnChange={handleColumnChange}
                highlightedId={highlightedId}
                isFetching={isFetching}
                isLoading={isLoading}
                minWidthClass="min-w-[840px]"
                actions={(user) => (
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
                                    onClick={() => onDeleteRequest(user.id)}
                                >
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                                <p>Удалить</p>
                            </TooltipContent>
                        </Tooltip>
                    </div>
                )}
            />
        </TooltipProvider>
    );
};