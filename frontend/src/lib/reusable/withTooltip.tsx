// frontend/src/lib/reusable/withTooltip.tsx
import React from "react";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@/components/ui/tooltip";

/**
 * Оборачивает content в Tooltip, если tooltipText не пустой и не «—».
 * Требует TooltipProvider выше по дереву (в DocumentTable/OrdersTable он есть).
 */
export const withTooltip = (
    content: React.ReactNode,
    tooltipText: string | null | undefined,
): React.ReactNode => {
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