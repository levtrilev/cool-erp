import { useState, useEffect } from "react";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import type { DateRange } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarIcon, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface DesktopCalendarPopoverProps {
    dateRange: DateRange | undefined;
    onSelect: (range: DateRange | undefined) => void;
    placeholder?: string;
    triggerClassName?: string; // ✅ Добавили проп
}

export function DesktopCalendarPopover({
    dateRange,
    onSelect,
    placeholder = "Выберите период",
    triggerClassName // ✅ Деструктурировали
}: DesktopCalendarPopoverProps) {
    const [open, setOpen] = useState(false);
    const [tempRange, setTempRange] = useState<DateRange | undefined>(dateRange);

    // Синхронизируем при открытии
    useEffect(() => {
        if (open) {
            setTempRange(dateRange);
        }
    }, [open, dateRange]);

    const handleApply = () => {
        onSelect(tempRange);
        setOpen(false);
    };

    const handleClear = () => {
        setTempRange(undefined);
        onSelect(undefined);
        setOpen(false);
    };

    const hasSelection = !!tempRange?.from;

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    variant="ghost"
                    className={cn(
                        // ✅ Убрали px-3 и h-full, добавили px-0 и h-9
                        "w-full justify-start text-left font-normal px-0 h-9 bg-transparent hover:bg-transparent",
                        !dateRange?.from && "text-muted-foreground",
                        triggerClassName
                    )}
                >
                    <CalendarIcon className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
                    <span className={cn("truncate", !dateRange?.from && "text-muted-foreground")}>
                        {dateRange?.from ? (
                            dateRange.to ? (
                                <>{format(dateRange.from, "dd.MM.yyyy", { locale: ru })} — {format(dateRange.to, "dd.MM.yyyy", { locale: ru })}</>
                            ) : (
                                format(dateRange.from, "dd.MM.yyyy", { locale: ru })
                            )
                        ) : (
                            placeholder
                        )}
                    </span>
                </Button>
            </PopoverTrigger>

            <PopoverContent className="w-auto p-0 max-h-[85vh] overflow-y-auto" align="start">
                <div className="p-3 px-4">
                    <Calendar
                        mode="range"
                        defaultMonth={tempRange?.from}
                        selected={tempRange}
                        onSelect={setTempRange}
                        numberOfMonths={2}
                        locale={ru}
                        className="[--cell-size:2rem] [&_.rdp-month]:w-full [&_.rdp-table]:w-full [&_.rdp-head_cell]:w-7 [&_.rdp-head_cell]:text-[0.65rem] [&_.rdp-cell]:w-7 [&_.rdp-cell]:h-7 [&_.rdp-cell]:p-0.5 [&_.rdp-day]:w-7 [&_.rdp-day]:h-7 [&_.rdp-day]:text-[0.7rem] [&_.rdp-caption_label]:text-xs [&_.rdp-caption_label]:font-medium [&_.rdp-month_caption]:mb-1 [&_.rdp-months]:gap-4 [&_.rdp-months]:flex-row [&_.rdp-row]:gap-0.5 [&_.rdp-day_range_start]:rounded-l-md [&_.rdp-day_range_end]:rounded-r-md"
                    />
                </div>

                {/* ✅ Кнопки применить и очистить */}
                <div className="border-t p-3 flex gap-2">
                    <Button
                        variant="outline"
                        className="w-1/3"
                        onClick={handleClear}
                    >
                        <Trash2 className="mr-2 h-4 w-4" />
                        Очистить
                    </Button>
                    <Button
                        className="w-2/3"
                        onClick={handleApply}
                        disabled={!hasSelection}
                    >
                        Применить
                    </Button>
                </div>
            </PopoverContent>
        </Popover>
    );
}