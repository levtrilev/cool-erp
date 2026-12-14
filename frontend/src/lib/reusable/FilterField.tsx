// frontend/src/lib/reusable/FilterField.tsx
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface FilterFieldProps {
    icon?: LucideIcon;
    hasValue?: boolean;
    onClear?: () => void;
    widthClass?: string;
    children: ReactNode;
    className?: string;
}

export const FilterField = ({
    icon: Icon,
    hasValue,
    onClear,
    widthClass = "lg:w-[320px]",
    children,
    className,
}: FilterFieldProps) => (
    <div
        className={cn(
            // ✅ Убеждаемся, что group на месте
            "group hover:text-foreground outline-none col-span-2 lg:col-span-1 flex items-center gap-2 border rounded-md px-3 h-9 bg-background w-full shrink-0 transition-colors",
            widthClass,
            className
        )}
    >
        {Icon && (
            <Icon
                // ✅ Добавляем group-hover:text-foreground
                className="h-4 w-4 text-muted-foreground shrink-0 transition-colors group-hover:text-foreground"
            />
        )}
        <div className="flex-1 min-w-0 outline-none">{children}</div>
        {hasValue && onClear && (
            <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground"
                onClick={onClear}
                type="button"
            >
                <X className="h-3 w-3" />
            </Button>
        )}
    </div>
);