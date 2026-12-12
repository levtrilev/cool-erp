// frontend/src/core/domains/components/DomainsCards.tsx
import React from "react";
import { CheckCircle2, PauseCircle, Copy, Trash2 } from "lucide-react"; // ✅ Добавили Copy
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { DomainResponseSchema } from "@/api/generated/coolERP.schemas";

interface DomainsCardsProps {
    items: DomainResponseSchema[];
    isFetching?: boolean;
    isLoading?: boolean;
    highlightedId: string | null;
    onEdit: (item: DomainResponseSchema) => void;
    onCopy: (item: DomainResponseSchema) => void; // ✅ Добавили
    onDelete: (id: string) => void;
}

export const DomainsCards = ({
    items, isFetching, isLoading, highlightedId, onEdit, onCopy, onDelete,
}: DomainsCardsProps) => {
    const withTooltip = (content: React.ReactNode, tooltipText: string | null | undefined) => {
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

    return (
        <TooltipProvider delayDuration={300}>
            <div className={`w-full space-y-3 pb-4 ${isFetching && !isLoading ? "opacity-60 transition-opacity" : ""}`}>
                {items.map((item) => (
                    <div key={item.id} className={`bg-card text-card-foreground border rounded-lg p-3 shadow-sm flex flex-col gap-2 ${highlightedId === item.id ? "ring-2 ring-primary bg-primary/5" : ""}`}>

                        {/* Шапка: Название слева, Префикс справа */}
                        <div className="flex justify-between items-start gap-2 border-b pb-2">
                            {withTooltip(
                                <button onClick={() => onEdit(item)} className="text-left font-medium text-sm hover:underline truncate flex items-center gap-1 w-full min-w-0">
                                    <span className="truncate">{item.name}</span>
                                </button>,
                                item.name
                            )}
                            <span className="text-xs text-muted-foreground whitespace-nowrap">
                                {item.prefix || "—"}
                            </span>
                        </div>

                        {/* Тело: Описание и Типов док. */}
                        <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                            <span className="flex gap-1 min-w-0">
                                <span className="shrink-0">Описание:</span>
                                {withTooltip(
                                    <span className="truncate">{item.description || "—"}</span>,
                                    item.description
                                )}
                            </span>
                            <span className="flex gap-1 min-w-0">
                                <span className="shrink-0">Типов док.:</span>
                                <span className="font-medium text-foreground">{item.doctypes_count || 0}</span>
                            </span>
                        </div>

                        {/* Подвал: Иконки статуса слева, кнопки справа */}
                        <div className="flex justify-between items-center mt-2 border-t pt-2">
                            <div className="flex items-center gap-1.5 text-xs">
                                {item.is_active ? (
                                    <span className="inline-flex items-center gap-1 text-green-600 dark:text-green-400">
                                        <CheckCircle2 className="h-3.5 w-3.5" /> Активен
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-1 text-red-500 dark:text-red-400">
                                        <PauseCircle className="h-3.5 w-3.5" /> Приостановлен
                                    </span>
                                )}
                            </div>
                            <div className="flex gap-1">
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onCopy(item)}>
                                            <Copy className="h-3.5 w-3.5" />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>Копировать</p></TooltipContent>
                                </Tooltip>

                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => onDelete(item.id)}>
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>Удалить</p></TooltipContent>
                                </Tooltip>
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </TooltipProvider>
    );
};