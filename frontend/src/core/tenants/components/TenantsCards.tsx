// frontend/src/core/tenants/components/TenantsCards.tsx
import { useState } from "react";
import { Copy, Trash2, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import type { TenantResponseSchema } from "@/api/generated/coolERP.schemas";
import { withTooltip } from "@/lib/reusable/withTooltip";

const VISIBLE_FIELDS_COUNT = 3;

interface TenantsCardsProps {
    items: TenantResponseSchema[];
    onEdit: (item: TenantResponseSchema) => void;
    onCopy: (item: TenantResponseSchema) => void;
    onDelete: (id: string) => void;
    highlightedId: string | null;
    isFetching?: boolean;
    // ✅ isLoading убран (гайд п.30.5): Page показывает DocumentListSkeleton
}

export const TenantsCards = ({
    items,
    onEdit,
    onCopy,
    onDelete,
    highlightedId,
    isFetching,
}: TenantsCardsProps) => {
    const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>(
        {},
    );
    const toggleCard = (id: string) =>
        setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));

    return (
        <TooltipProvider delayDuration={300}>
            <div
                className={`w-full overflow-y-auto max-h-[calc(100dvh-340px)] min-h-[300px] rounded-md space-y-3 pb-4 ${isFetching ? "opacity-60 transition-opacity" : ""
                    }`}
            >
                {items.map((item) => {
                    const allFields = [
                        { label: "Описание", value: item.description || "—" },
                    ];
                    const isExpanded = expandedCards[item.id];
                    const visibleFields = isExpanded
                        ? allFields
                        : allFields.slice(0, VISIBLE_FIELDS_COUNT);
                    const hiddenCount = allFields.length - VISIBLE_FIELDS_COUNT;

                    return (
                        <div
                            key={item.id}
                            className={`bg-card text-card-foreground border rounded-lg p-3 shadow-sm flex flex-col gap-2 ${highlightedId === item.id
                                ? "ring-2 ring-primary bg-primary/5"
                                : ""
                                }`}
                        >
                            <div className="flex justify-between items-start gap-2 border-b pb-2">
                                {withTooltip(
                                    <button
                                        onClick={() => onEdit(item)}
                                        className="text-left font-medium text-sm hover:underline truncate w-full"
                                    >
                                        <span className="truncate">{item.name}</span>
                                    </button>,
                                    item.name,
                                )}
                            </div>

                            <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                                {visibleFields.map((field, idx) => (
                                    <span key={idx} className="flex gap-1 min-w-0">
                                        <span className="shrink-0">{field.label}:</span>
                                        {withTooltip(
                                            <span className="truncate">{field.value}</span>,
                                            field.value !== "—" ? field.value : undefined,
                                        )}
                                    </span>
                                ))}
                            </div>

                            {hiddenCount > 0 && (
                                <Button
                                    variant="link"
                                    size="sm"
                                    className="text-xs h-6 px-0 text-muted-foreground hover:text-foreground mt-0 font-semibold w-fit"
                                    onClick={() => toggleCard(item.id)}
                                >
                                    {isExpanded ? (
                                        <>
                                            Свернуть <ChevronUp className="h-3 w-3 ml-1" />
                                        </>
                                    ) : (
                                        <>
                                            Показать все ({hiddenCount}){" "}
                                            <ChevronDown className="h-3 w-3 ml-1" />
                                        </>
                                    )}
                                </Button>
                            )}

                            <div className="flex justify-between items-center mt-2 border-t pt-2">
                                <div className="flex items-center gap-2">
                                    <span
                                        className={`h-2 w-2 shrink-0 rounded-full ${item.active
                                            ? "bg-emerald-500"
                                            : "bg-muted-foreground/30"
                                            }`}
                                    />
                                    <span className="text-sm text-muted-foreground">
                                        {item.active ? "Активна" : "Неактивна"}
                                    </span>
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