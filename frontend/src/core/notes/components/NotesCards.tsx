// frontend/src/core/notes/components/NotesCards.tsx
import React, { useState } from "react";
import { Lock, Copy, Trash2, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import { DOC_STATUS_LABELS } from "../schemas";

interface NotesCardsProps {
    items: any[];
    onEdit: (item: any) => void;
    onCopy: (item: any) => void;
    onDelete: (id: string) => void;
    highlightedId: string | null;
    isFetching?: boolean;
    isLoading?: boolean;
    sortColumnId: string | null;
}

export const NotesCards = ({
    items,
    onEdit,
    onCopy,
    onDelete,
    highlightedId,
    isFetching,
    isLoading,
    sortColumnId,
}: NotesCardsProps) => {
    // ✅ Стейт для раскрытия карточек (ключ - id заметки)
    const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});

    const toggleCard = (id: string) => {
        setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));
    };

    const getGroupDate = (item: any) => {
        if (sortColumnId === "doc_date") {
            return item.doc_date
                ? new Date(item.doc_date).toLocaleDateString("ru-RU", {
                    day: "numeric", month: "long", year: "numeric",
                })
                : "Без даты";
        }
        if (sortColumnId === "updated_at") {
            return item.updated_at
                ? new Date(item.updated_at).toLocaleDateString("ru-RU", {
                    day: "numeric", month: "long", year: "numeric",
                })
                : "Без даты";
        }
        return null;
    };

    // Вспомогательная функция для обертки в тултип
    const withTooltip = (content: React.ReactNode, tooltipText: string | null | undefined) => {
        if (!tooltipText || tooltipText === "—") return content;
        return (
            <Tooltip>
                <TooltipTrigger asChild>
                    {content}
                </TooltipTrigger>
                <TooltipContent className="w-max max-w-[280px]">
                    <p className="break-words">{tooltipText}</p>
                </TooltipContent>
            </Tooltip>
        );
    };

    return (
        <TooltipProvider delayDuration={300}>
            <div
                className={`w-full overflow-y-auto max-h-[calc(100dvh-420px)] min-h-[300px] rounded-md space-y-3 pb-4 ${isFetching && !isLoading ? "opacity-60 transition-opacity" : ""}`}
            >
                {items.map((item, index, array) => {
                    const currentGroupDate = getGroupDate(item);
                    const prevGroupDate = index > 0 ? getGroupDate(array[index - 1]) : null;
                    const showDateHeader = currentGroupDate !== null && currentGroupDate !== prevGroupDate;

                    // ✅ Формируем список ВСЕХ полей
                    const allFields = [
                        { label: "Раздел", value: item.section_name || "—" },
                        { label: "Автор", value: item.author_name || "—" },
                        {
                            label: "Обновлено", value: new Date(item.updated_at).toLocaleString("ru-RU", {
                                day: '2-digit', month: '2-digit', year: 'numeric',
                                hour: '2-digit', minute: '2-digit'
                            })
                        },
                        {
                            label: "Дата док.", value: item.doc_date ? new Date(item.doc_date).toLocaleDateString("ru-RU") : "—"
                        },
                    ];

                    const isExpanded = expandedCards[item.id];
                    // Показываем первые 3, остальные — только если раскрыто
                    const visibleFields = isExpanded ? allFields : allFields.slice(0, 3);
                    const hiddenCount = allFields.length - 3;

                    return (
                        <React.Fragment key={item.id}>
                            {showDateHeader && (
                                <div className="sticky top-0 z-10 py-2 px-1 font-semibold text-muted-foreground text-xs uppercase tracking-wider bg-background border-b">
                                    {currentGroupDate}
                                </div>
                            )}

                            <div
                                className={`bg-card text-card-foreground border rounded-lg p-3 shadow-sm flex flex-col gap-2 ${highlightedId === item.id ? "ring-2 ring-primary bg-primary/5" : ""}`}
                            >
                                {/* Шапка карточки */}
                                <div className="flex justify-between items-start gap-2 border-b pb-2">
                                    {withTooltip(
                                        <button
                                            onClick={() => onEdit(item)}
                                            className="text-left font-medium text-sm hover:underline truncate flex items-center gap-1 w-full min-w-0"
                                        >
                                            {item.is_editing_locked && <Lock className="h-3 w-3 text-amber-500 shrink-0" />}
                                            <span className="truncate">{item.title}</span>
                                        </button>,
                                        item.title
                                    )}
                                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                                        {item.doc_number || "—"}
                                    </span>
                                </div>

                                {/* ✅ Данные: с truncate и тултипом */}
                                <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                                    {visibleFields.map((field, idx) => (
                                        <span key={idx} className="flex gap-1 min-w-0">
                                            <span className="shrink-0">{field.label}:</span>
                                            {withTooltip(
                                                <span className="truncate">{field.value}</span>,
                                                field.value !== "—" ? field.value : undefined
                                            )}
                                        </span>
                                    ))}
                                </div>

                                {/* ✅ Кнопка "Показать все" */}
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
                                                Показать все ({hiddenCount}) <ChevronDown className="h-3 w-3 ml-1" />
                                            </>
                                        )}
                                    </Button>
                                )}

                                {/* Статус и действия */}
                                <div className="flex justify-between items-center mt-2 border-t pt-2">
                                    <Badge variant="secondary" className="text-xs">
                                        {DOC_STATUS_LABELS[item.doc_status] ?? item.doc_status}
                                    </Badge>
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