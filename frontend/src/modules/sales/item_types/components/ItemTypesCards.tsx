// frontend/src/modules/sales/item_types/components/ItemTypesCards.tsx
import React, { useState } from "react";
import { Lock, Copy, Trash2, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { SalesItemTypeResponseSchema } from "@/api/generated/coolERP.schemas";
import { ITEM_CLASS_LABELS } from "../schemas";

interface ItemTypesCardsProps {
    items: SalesItemTypeResponseSchema[];
    onEdit: (item: SalesItemTypeResponseSchema) => void;
    onCopy: (item: SalesItemTypeResponseSchema) => void;
    onDelete: (id: string) => void;
    highlightedId: string | null;
    isFetching?: boolean;
    isLoading?: boolean;
    sortColumnId: string | null;
}

export const ItemTypesCards = ({
    items, onEdit, onCopy, onDelete, highlightedId, isFetching, isLoading, sortColumnId,
}: ItemTypesCardsProps) => {
    const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
    const toggleCard = (id: string) => setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));

    const getGroupDate = (item: SalesItemTypeResponseSchema) => {
        if (sortColumnId === "updated_at") {
            return item.updated_at ? new Date(item.updated_at).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }) : "Без даты";
        }
        return null;
    };

    const withTooltip = (content: React.ReactNode, text: string | null | undefined) => {
        if (!text || text === "—") return content;
        return (
            <Tooltip>
                <TooltipTrigger asChild>{content}</TooltipTrigger>
                <TooltipContent className="w-max max-w-[280px]"><p className="break-words">{text}</p></TooltipContent>
            </Tooltip>
        );
    };

    return (
        <TooltipProvider delayDuration={300}>
            <div className={`w-full overflow-y-auto max-h-[calc(100dvh-420px)] min-h-[300px] rounded-md space-y-3 pb-4 ${isFetching && !isLoading ? "opacity-60 transition-opacity" : ""}`}>
                {items.map((item, index, array) => {
                    const currentGroupDate = getGroupDate(item);
                    const prevGroupDate = index > 0 ? getGroupDate(array[index - 1]) : null;
                    const showDateHeader = currentGroupDate !== null && currentGroupDate !== prevGroupDate;

                    const allFields = [
                        { label: "Тип", value: ITEM_CLASS_LABELS[item.item_class] ?? item.item_class },
                        { label: "НДС", value: `${Number(item.vat_rate).toFixed(2)}%` },
                        { label: "Ед. изм.", value: item.base_uom || "—" },
                        { label: "Номер", value: item.doc_number || "—" },
                        { label: "Обновлено", value: new Date(item.updated_at).toLocaleString("ru-RU", { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) },
                    ];

                    const isExpanded = expandedCards[item.id];
                    const visibleFields = isExpanded ? allFields : allFields.slice(0, 3);
                    const hiddenCount = allFields.length - 3;

                    return (
                        <React.Fragment key={item.id}>
                            {showDateHeader && (
                                <div className="sticky top-0 z-10 py-2 px-1 font-semibold text-muted-foreground text-xs uppercase tracking-wider bg-background border-b">
                                    {currentGroupDate}
                                </div>
                            )}
                            <div className={`bg-card text-card-foreground border rounded-lg p-3 shadow-sm flex flex-col gap-2 ${highlightedId === item.id ? "ring-2 ring-primary bg-primary/5" : ""}`}>
                                <div className="flex justify-between items-start gap-2 border-b pb-2">
                                    {withTooltip(
                                        <button onClick={() => onEdit(item)} className="text-left font-medium text-sm hover:underline truncate flex items-center gap-1 w-full min-w-0">
                                            {item.is_editing_locked && <Lock className="h-3 w-3 text-amber-500 shrink-0" />}
                                            <span className="truncate">{item.name}</span>
                                        </button>,
                                        item.name
                                    )}
                                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                                        {item.doc_number || "—"}
                                    </span>
                                </div>

                                <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                                    {visibleFields.map((field, idx) => (
                                        <span key={idx} className="flex gap-1 min-w-0">
                                            <span className="shrink-0">{field.label}:</span>
                                            {withTooltip(<span className="truncate">{field.value}</span>, field.value !== "—" ? field.value : undefined)}
                                        </span>
                                    ))}
                                </div>

                                {hiddenCount > 0 && (
                                    <Button variant="link" size="sm" className="text-xs h-6 px-0 text-muted-foreground hover:text-foreground font-semibold w-fit" onClick={() => toggleCard(item.id)}>
                                        {isExpanded ? <>Свернуть <ChevronUp className="h-3 w-3 ml-1" /></> : <>Показать все ({hiddenCount}) <ChevronDown className="h-3 w-3 ml-1" /></>}
                                    </Button>
                                )}

                                <div className="flex justify-between items-center mt-2 border-t pt-2">
                                    <Badge variant="secondary" className="text-xs">
                                        {ITEM_CLASS_LABELS[item.item_class] ?? item.item_class}
                                    </Badge>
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
                        </React.Fragment>
                    );
                })}
            </div>
        </TooltipProvider>
    );
};