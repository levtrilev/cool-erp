// frontend/src/modules/business_partners/components/CompaniesCards.tsx
import React, { useMemo, useState } from "react";
import { Lock, Copy, Trash2, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import type { BpCompanyResponseSchema } from "@/api/generated/coolERP.schemas";
import {
    getCompanyGroupDate,
    type CompanyResponseWithNames,
} from "../companies.utils";
import type { ColumnId } from "../companies.constants";
import { withTooltip } from "@/lib/reusable/withTooltip";

const VISIBLE_FIELDS_COUNT = 3;

const EMPTY_COMPANIES: BpCompanyResponseSchema[] = [];

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
});

interface CompaniesCardsProps {
    items: BpCompanyResponseSchema[];
    onEdit: (item: BpCompanyResponseSchema) => void;
    onCopy: (item: BpCompanyResponseSchema) => void;
    onDelete: (id: string) => void;
    highlightedId: string | null;
    isFetching?: boolean;
    sortColumnId: ColumnId | null;
}

export const CompaniesCards = ({
    items = EMPTY_COMPANIES,
    onEdit,
    onCopy,
    onDelete,
    highlightedId,
    isFetching,
    sortColumnId,
}: CompaniesCardsProps) => {
    const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});

    const toggleCard = (id: string) => {
        setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));
    };

    const groupKeys = useMemo(
        () => items.map((item) => getCompanyGroupDate(item, sortColumnId)),
        [items, sortColumnId],
    );

    return (
        <TooltipProvider delayDuration={300}>
            <div
                className={`w-full h-full overflow-y-auto max-h-[calc(100dvh-340px)] min-h-[300px] rounded-md space-y-3 pb-4 ${isFetching ? "opacity-60 transition-opacity" : ""
                    }`}
            >
                {items.map((item, index) => {
                    const withNames = item as CompanyResponseWithNames;
                    const currentGroupDate = groupKeys[index];
                    const prevGroupDate = index > 0 ? groupKeys[index - 1] : null;
                    const showDateHeader =
                        currentGroupDate !== null && currentGroupDate !== prevGroupDate;

                    const allFields = [
                        { label: "ИНН", value: item.inn || "—" },
                        { label: "Раздел", value: withNames.section_name || "—" },
                        { label: "Регион", value: withNames.region_name || "—" },
                        { label: "Телефон", value: item.phone || "—" },
                        {
                            label: "Обновлено",
                            value: item.updated_at
                                ? DATE_TIME_FORMATTER.format(new Date(item.updated_at))
                                : "—",
                        },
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
                                    {withTooltip(
                                        <button
                                            onClick={() => onEdit(item)}
                                            className="text-left font-medium text-sm hover:underline truncate flex items-center gap-1 w-full min-w-0"
                                        >
                                            {item.is_editing_locked && (
                                                <Lock className="h-3 w-3 text-amber-500 shrink-0" />
                                            )}
                                            <span className="truncate">{item.name}</span>
                                        </button>,
                                        item.name,
                                    )}
                                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                                        {withNames.doc_number || "—"}
                                    </span>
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
                                    <div className="flex gap-1">
                                        {item.is_customer && (
                                            <Badge variant="secondary" className="text-xs">
                                                Клиент
                                            </Badge>
                                        )}
                                        {item.is_supplier && (
                                            <Badge variant="secondary" className="text-xs">
                                                Поставщик
                                            </Badge>
                                        )}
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
                                                    className="h-7 w-7 text-destructive hover:text-destructive"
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
                        </React.Fragment>
                    );
                })}
            </div>
        </TooltipProvider>
    );
};
