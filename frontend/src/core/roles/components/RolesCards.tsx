// frontend/src/core/roles/components/RolesCards.tsx
import { useState } from "react";
import { Copy, Trash2, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";
import type { RoleResponseSchema } from "@/api/generated/coolERP.schemas";

interface RolesCardsProps {
    items: RoleResponseSchema[];
    isFetching: boolean;
    isLoading: boolean;
    highlightedId: string | null;
    onEdit: (role: RoleResponseSchema) => void;
    onCopy: (role: RoleResponseSchema) => void;
    onDelete: (id: string) => void;
}

const VISIBLE_FIELDS_COUNT = 2; // Описание и Разделы

export const RolesCards = ({
    items,
    isFetching,
    isLoading,
    highlightedId,
    onEdit,
    onCopy,
    onDelete,
}: RolesCardsProps) => {
    const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});

    const toggleCard = (id: string) => setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));

    // ✅ withTooltip с проверкой "—" (гайд п.5, п.6).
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
            <div className={`w-full overflow-y-auto max-h-[calc(100dvh-420px)] min-h-[300px] rounded-md space-y-3 pb-4 ${isFetching && !isLoading ? "opacity-60 transition-opacity" : ""}`}>
                {items.map((role) => {
                    const isExpanded = expandedCards[role.id];

                    const allFields = [
                        { label: "Описание", value: role.description || "—" },
                        { label: "Разделы", value: role.section_names?.join(", ") || "Не назначены" },
                        { label: "Пользователи", value: role.user_names?.join(", ") || "Не назначены" },
                    ];

                    const visibleFields = isExpanded ? allFields : allFields.slice(0, VISIBLE_FIELDS_COUNT);
                    const hiddenCount = allFields.length - VISIBLE_FIELDS_COUNT;

                    return (
                        <div
                            key={role.id}
                            className={`bg-card text-card-foreground border rounded-lg p-3 shadow-sm flex flex-col gap-2 ${highlightedId === role.id ? "ring-2 ring-primary bg-primary/5" : ""}`}
                        >
                            {/* Шапка: Название */}
                            <div className="flex justify-between items-start gap-2 border-b pb-2">
                                {withTooltip(
                                    <button
                                        onClick={() => onEdit(role)}
                                        className="text-left font-medium text-sm hover:underline truncate w-full min-w-0"
                                    >
                                        {role.name}
                                    </button>,
                                    role.name,
                                )}
                            </div>

                            {/* Данные */}
                            <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                                {visibleFields.map((field, idx) => (
                                    <div key={idx} className="flex flex-col gap-1 min-w-0">
                                        <span className="shrink-0 font-medium text-foreground">{field.label}:</span>
                                        {withTooltip(
                                            <span className="truncate">{field.value}</span>,
                                            field.value !== "—" ? field.value : undefined,
                                        )}
                                    </div>
                                ))}
                            </div>

                            {/* Показать все */}
                            {hiddenCount > 0 && (
                                <Button
                                    variant="link"
                                    size="sm"
                                    className="text-xs h-6 px-0 text-muted-foreground hover:text-foreground mt-0 font-semibold w-fit"
                                    onClick={() => toggleCard(role.id)}
                                >
                                    {isExpanded ? (
                                        <>Свернуть <ChevronUp className="h-3 w-3 ml-1" /></>
                                    ) : (
                                        <>Показать все ({hiddenCount}) <ChevronDown className="h-3 w-3 ml-1" /></>
                                    )}
                                </Button>
                            )}

                            {/* Подвал: кнопки */}
                            <div className="flex justify-end items-center mt-2 border-t pt-2 gap-1">
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onCopy(role)}>
                                            <Copy className="h-3.5 w-3.5" />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>Копировать</p></TooltipContent>
                                </Tooltip>
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => onDelete(role.id)}>
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                    </TooltipTrigger>
                                    <TooltipContent><p>Удалить</p></TooltipContent>
                                </Tooltip>
                            </div>
                        </div>
                    );
                })}
            </div>
        </TooltipProvider>
    );
};