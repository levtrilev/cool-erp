// frontend/src/core/doctypes/components/DoctypesCards.tsx
import { Copy, Trash2, CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import type { DoctypeResponseSchema } from "@/api/generated/coolERP.schemas";
import type { DoctypeResponseWithNames } from "../doctypes.utils";
import { withTooltip } from "@/lib/reusable/withTooltip";

interface DoctypesCardsProps {
    items: DoctypeResponseSchema[];
    onEdit: (item: DoctypeResponseSchema) => void;
    onCopy: (item: DoctypeResponseSchema) => void;
    onDelete: (id: string) => void;
    highlightedId: string | null;
    isFetching?: boolean;
    // ✅ isLoading убран (гайд п.30.5): Page показывает DocumentListSkeleton
    sortColumnId: string | null;
}

export const DoctypesCards = ({
    items,
    onEdit,
    onCopy,
    onDelete,
    highlightedId,
    isFetching,
    sortColumnId,
}: DoctypesCardsProps) => {
    void sortColumnId;

    return (
        <TooltipProvider delayDuration={300}>
            <div
                className={`w-full overflow-y-auto max-h-[calc(100dvh-340px)] min-h-[300px] rounded-md space-y-3 pb-4 ${isFetching ? "opacity-60 transition-opacity" : ""
                    }`}
            >
                {items.map((item) => {
                    const withNames = item as DoctypeResponseWithNames;
                    const domainName = withNames.domain_name || "—";

                    return (
                        <div
                            key={item.id}
                            className={`bg-card text-card-foreground rounded-lg p-3 shadow-sm flex flex-col gap-2 ${highlightedId === item.id
                                    ? "ring-2 ring-primary bg-primary/5"
                                    : ""
                                }`}
                        >
                            <div className="flex justify-between items-start gap-2 border-b pb-2">
                                {withTooltip(
                                    <button
                                        onClick={() => onEdit(item)}
                                        className="text-left font-medium text-sm hover:underline truncate flex items-center gap-1 w-full"
                                    >
                                        <span className="truncate">{item.doctype_name}</span>
                                    </button>,
                                    item.doctype_name,
                                )}
                                <span className="text-xs text-muted-foreground whitespace-nowrap">
                                    {item.doctype}
                                </span>
                            </div>

                            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-muted-foreground py-1">
                                <div className="flex items-center gap-1 min-w-0">
                                    <span className="shrink-0">Домен:</span>
                                    {withTooltip(
                                        <span className="truncate font-medium text-foreground">
                                            {domainName}
                                        </span>,
                                        domainName,
                                    )}
                                </div>

                                <div className="flex items-center gap-1">
                                    <span className="shrink-0">Организаций:</span>
                                    <span className="font-medium text-foreground">
                                        {item.tenant_ids?.length || 0}
                                    </span>
                                </div>

                                <div className="flex items-center gap-1.5">
                                    {item.apply_or_tags ? (
                                        <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                                    ) : (
                                        <XCircle className="h-4 w-4 shrink-0 text-muted-foreground/30" />
                                    )}
                                    <span className="truncate">Разреш. тэги</span>
                                </div>

                                <div className="flex items-center gap-1.5">
                                    {item.apply_and_tags ? (
                                        <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                                    ) : (
                                        <XCircle className="h-4 w-4 shrink-0 text-muted-foreground/30" />
                                    )}
                                    <span className="truncate">Обяз. тэги</span>
                                </div>

                                <div className="flex items-center gap-1.5">
                                    {item.audit_read ? (
                                        <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                                    ) : (
                                        <XCircle className="h-4 w-4 shrink-0 text-muted-foreground/30" />
                                    )}
                                    <span className="truncate">Аудит чтения</span>
                                </div>
                            </div>

                            <div className="flex justify-between items-center mt-1 border-t pt-2">
                                <div
                                    className={`flex items-center gap-1.5 text-xs font-medium ${item.is_active
                                            ? "text-green-600 dark:text-green-400"
                                            : "text-red-500 dark:text-red-400"
                                        }`}
                                >
                                    {item.is_active ? (
                                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                                    ) : (
                                        <XCircle className="h-4 w-4 shrink-0" />
                                    )}
                                    {item.is_active ? "Активен" : "Приостановлен"}
                                </div>

                                <div className="flex gap-1">
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7"
                                                onClick={() => onCopy(item)}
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
                                                className="h-7 w-7 text-destructive"
                                                onClick={() => onDelete(item.id)}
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
                        </div>
                    );
                })}
            </div>
        </TooltipProvider>
    );
};
