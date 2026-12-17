// frontend/src/core/sections/components/SectionsCards.tsx
import React, { useMemo, useState } from "react";
import { Trash2, ChevronDown, ChevronUp, ShieldCheck, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import type { SectionResponseSchema } from "@/api/generated/coolERP.schemas";
import { SECTION_TYPE_LABELS } from "../schemas";
import {
    getSectionGroupDate,
    formatSectionDateTime,
} from "../sections.utils";
import { withTooltip } from "@/lib/reusable/withTooltip";

const VISIBLE_FIELDS_COUNT = 3;

interface SectionsCardsProps {
    items: SectionResponseSchema[];
    onEdit: (item: SectionResponseSchema) => void;
    onDelete: (id: string) => void;
    onCopy: (item: SectionResponseSchema) => void;
    highlightedId: string | null;
    isFetching?: boolean;
    // ✅ isLoading убран (гайд п.30.5): Page показывает DocumentListSkeleton
    canManageSections: boolean;
    sortColumnId: string | null;
}

export const SectionsCards = ({
    items,
    onEdit,
    onDelete,
    onCopy,
    highlightedId,
    isFetching,
    canManageSections,
    sortColumnId,
}: SectionsCardsProps) => {
    const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>(
        {},
    );

    const toggleCard = (id: string) =>
        setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));

    // ✅ groupKeys — useMemo (1× на строку, не 2×) — гайд п.30.6
    const groupKeys = useMemo(
        () => items.map((item) => getSectionGroupDate(item, sortColumnId)),
        [items, sortColumnId],
    );

    return (
        <TooltipProvider delayDuration={300}>
            <div
                className={`w-full overflow-y-auto max-h-[calc(100dvh-340px)] min-h-[300px] rounded-md space-y-3 pb-4 ${isFetching ? "opacity-60 transition-opacity" : ""
                    }`}
            >
                {items.map((item, index) => {
                    const currentGroupDate = groupKeys[index];
                    const prevGroupDate = index > 0 ? groupKeys[index - 1] : null;
                    const showDateHeader =
                        currentGroupDate !== null && currentGroupDate !== prevGroupDate;

                    const type = item.section_type;
                    let dotColor = "bg-muted-foreground/30";
                    if (type === "platform") dotColor = "bg-purple-500";
                    else if (type === "tenant_default") dotColor = "bg-blue-500";
                    else if (type === "custom") dotColor = "bg-emerald-500";

                    const typeLabel =
                        item.section_type_label || SECTION_TYPE_LABELS[type] || type;

                    const allFields = [
                        {
                            label: "Организация",
                            value: (item as { tenant_name?: string }).tenant_name ?? "—",
                        },
                        { label: "Описание", value: item.description ?? "—" },
                        { label: "Обновлено", value: formatSectionDateTime(item.updated_at) },
                    ];

                    const isExpanded = expandedCards[item.id];
                    const visibleFields = isExpanded
                        ? allFields
                        : allFields.slice(0, VISIBLE_FIELDS_COUNT);
                    const hiddenCount = allFields.length - VISIBLE_FIELDS_COUNT;

                    return (
                        <React.Fragment key={item.id}>
                            {showDateHeader && (
                                <div className="sticky top-0 z-10 py-2 px-1 font-semibold text-muted-foreground text-xs uppercase tracking-wider bg-background border-b">
                                    {currentGroupDate}
                                </div>
                            )}
                            <div
                                className={`bg-card text-card-foreground border rounded-lg p-3 shadow-sm flex flex-col gap-2 ${highlightedId === item.id
                                        ? "ring-2 ring-primary bg-primary/5"
                                        : ""
                                    }`}
                            >
                                <div className="flex justify-between items-start gap-2 border-b pb-2">
                                    <button
                                        onClick={() => !item.is_protected && canManageSections && onEdit(item)}
                                        className={`text-left font-medium text-sm ${!item.is_protected && canManageSections
                                                ? "hover:underline"
                                                : ""
                                            } truncate w-full`}
                                    >
                                        <span className="truncate">{item.name}</span>
                                    </button>
                                </div>

                                <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                                    {visibleFields.map((field, idx) => (
                                        <span key={idx} className="flex gap-1 min-w-0">
                                            <span className="shrink-0">{field.label}:</span>
                                            {typeof field.value === "string" ? (
                                                withTooltip(
                                                    <span className="truncate">{field.value}</span>,
                                                    field.value !== "—" ? field.value : undefined,
                                                )
                                            ) : (
                                                field.value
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
                                            className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`}
                                        />
                                        <span className="text-sm text-muted-foreground">
                                            {typeLabel}
                                        </span>
                                    </div>
                                    <div className="flex gap-1">
                                        {item.is_protected ? (
                                            <Tooltip>
                                                <TooltipTrigger asChild>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-7 w-7 text-muted-foreground"
                                                        disabled
                                                    >
                                                        <ShieldCheck className="h-3.5 w-3.5" />
                                                    </Button>
                                                </TooltipTrigger>
                                                <TooltipContent>Защищён</TooltipContent>
                                            </Tooltip>
                                        ) : canManageSections ? (
                                            <>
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
                                                    <TooltipContent>Копировать</TooltipContent>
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
                                                    <TooltipContent>Удалить</TooltipContent>
                                                </Tooltip>
                                            </>
                                        ) : null}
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