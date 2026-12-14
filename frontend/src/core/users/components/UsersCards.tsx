// frontend/src/core/users/components/UsersCards.tsx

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

interface UsersCardsProps {
    items: UserResponseSchema[];
    isFetching: boolean;
    isLoading: boolean;
    highlightedId: string | null;
    onEdit: (user: UserResponseSchema) => void;
    onCopy: (user: UserResponseSchema) => void;
    onDeleteRequest: (userId: string) => void;
}

const withTooltip = (
    content: React.ReactNode,
    tooltipText: string | null | undefined,
) => {
    if (!tooltipText || tooltipText === "—") return content;
    return (
        <Tooltip>
            <TooltipTrigger asChild>{content}</TooltipTrigger>
            <TooltipContent className="w-max max-w-[280px]">
                <p className="break-words">{tooltipText}</p>
            </TooltipContent>
        </Tooltip>
    );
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
            <span className="text-xs text-muted-foreground">{label}</span>
        </div>
    );
};

export const UsersCards = ({
    items,
    isFetching,
    isLoading,
    highlightedId,
    onEdit,
    onCopy,
    onDeleteRequest,
}: UsersCardsProps) => {
    return (
        <TooltipProvider delayDuration={300}>
            <div
                className={`w-full overflow-y-auto max-h-[calc(100dvh-420px)] min-h-[300px] rounded-md space-y-3 pb-4 ${isFetching && !isLoading ? "opacity-60 transition-opacity" : ""
                    }`}
            >
                {items.map((user) => (
                    <div
                        key={user.id}
                        className={`bg-card text-card-foreground border rounded-lg p-3 shadow-sm flex flex-col gap-2 ${highlightedId === user.id
                            ? "ring-2 ring-primary bg-primary/5"
                            : ""
                            }`}
                    >
                        <div className="flex justify-between items-start gap-2 border-b pb-2">
                            {withTooltip(
                                <button
                                    onClick={() => onEdit(user)}
                                    className="text-left font-medium text-sm hover:underline truncate flex items-center gap-1 w-full min-w-0"
                                >
                                    <span className="truncate">{user.name}</span>
                                </button>,
                                user.name,
                            )}
                            <span className="shrink-0">{renderRole(user)}</span>
                        </div>

                        <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                            <span className="flex gap-1 min-w-0">
                                <span className="shrink-0">Email:</span>
                                {withTooltip(
                                    <span className="truncate">{user.email}</span>,
                                    user.email,
                                )}
                            </span>
                            <span className="flex gap-1 min-w-0">
                                <span className="shrink-0">Организация:</span>
                                {withTooltip(
                                    <span className="truncate">
                                        {user.tenant_name ?? "—"}
                                    </span>,
                                    user.tenant_name,
                                )}
                            </span>
                        </div>

                        <div className="flex justify-end mt-2 border-t pt-2 gap-1">
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-7 w-7"
                                        onClick={() => onCopy(user)}
                                    >
                                        <Copy className="h-3.5 w-3.5" />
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
                                        className="h-7 w-7 text-destructive hover:text-destructive"
                                        onClick={() => onDeleteRequest(user.id)}
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent>
                                    <p>Удалить</p>
                                </TooltipContent>
                            </Tooltip>
                        </div>
                    </div>
                ))}
            </div>
        </TooltipProvider>
    );
};