// frontend/src/lib/reusable/PeriodDatePicker.tsx
import { useState } from "react";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
    Drawer,
    DrawerContent,
    DrawerHeader,
    DrawerTitle,
    DrawerTrigger,
    DrawerFooter,
} from "@/components/ui/drawer";
import { CalendarIcon, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/components/hooks/useMediaQuery";
import type { DateRange } from "@/lib/reusable/DateRange";

interface PeriodDatePickerProps {
    dateRange: DateRange | undefined;
    onSelect: (range: DateRange | undefined) => void;
    placeholder?: string;
    /** Доп. классы для кнопки-триггера (десктоп и мобилка). */
    triggerClassName?: string;
}

const CALENDAR_BASE_CLASSES =
    "[--cell-size:2rem] [&_.rdp-month]:w-full [&_.rdp-table]:w-full " +
    "[&_.rdp-head_cell]:text-[0.65rem] [&_.rdp-cell]:p-0.5 " +
    "[&_.rdp-day]:text-[0.7rem] [&_.rdp-caption_label]:font-medium " +
    "[&_.rdp-row]:gap-0.5 [&_.rdp-day_range_start]:rounded-l-md " +
    "[&_.rdp-day_range_end]:rounded-r-md";

const CALENDAR_DESKTOP_CLASSES =
    CALENDAR_BASE_CLASSES +
    " [&_.rdp-head_cell]:w-7 [&_.rdp-cell]:w-7 [&_.rdp-cell]:h-7 " +
    "[&_.rdp-day]:w-7 [&_.rdp-day]:h-7 [&_.rdp-caption_label]:text-xs " +
    "[&_.rdp-month_caption]:mb-1 [&_.rdp-months]:gap-4 " +
    "[&_.rdp-months]:flex-row";

const CALENDAR_MOBILE_CLASSES =
    CALENDAR_BASE_CLASSES +
    " w-full [&_.rdp-months]:gap-4 [&_.rdp-months]:justify-center " +
    "[&_.rdp-table]:table-fixed [&_.rdp-head_cell]:w-full " +
    "[&_.rdp-cell]:w-full [&_.rdp-cell]:h-8 [&_.rdp-day]:w-full " +
    "[&_.rdp-day]:h-8 [&_.rdp-caption_label]:text-sm " +
    "[&_.rdp-month_caption]:mb-2";

export function PeriodDatePicker({
    dateRange,
    onSelect,
    placeholder = "Выберите период",
    triggerClassName,
}: PeriodDatePickerProps) {
    const isMobile = useMediaQuery("(max-width: 1023px)");
    const [open, setOpen] = useState(false);
    const [tempRange, setTempRange] = useState<DateRange | undefined>(dateRange);

    const handleOpenChange = (isOpen: boolean) => {
        setOpen(isOpen);
        if (isOpen) {
            setTempRange(dateRange);
            if (document.activeElement instanceof HTMLElement) {
                document.activeElement.blur();
            }
        }
    };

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

    const triggerContent = (
        <>
            <CalendarIcon className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
            <span className={cn("truncate", !dateRange?.from && "text-muted-foreground")}>
                {dateRange?.from ? (
                    dateRange.to ? (
                        <>
                            {format(dateRange.from, "dd.MM.yyyy", { locale: ru })} —{" "}
                            {format(dateRange.to, "dd.MM.yyyy", { locale: ru })}
                        </>
                    ) : (
                        format(dateRange.from, "dd.MM.yyyy", { locale: ru })
                    )
                ) : (
                    placeholder
                )}
            </span>
        </>
    );

    const triggerClasses = cn(
        "w-full justify-start text-left font-normal px-0 h-9 bg-transparent hover:bg-transparent",
        !dateRange?.from && "text-muted-foreground",
        triggerClassName,
    );

    const calendar = (
        <Calendar
            mode="range"
            defaultMonth={tempRange?.from}
            selected={tempRange}
            onSelect={setTempRange}
            numberOfMonths={2}
            locale={ru}
            className={isMobile ? CALENDAR_MOBILE_CLASSES : CALENDAR_DESKTOP_CLASSES}
        />
    );

    if (isMobile) {
        return (
            <Drawer open={open} onOpenChange={handleOpenChange}>
                <DrawerTrigger asChild>
                    <Button
                        variant="ghost"
                        className={cn(triggerClasses, "active:bg-transparent")}
                    >
                        {triggerContent}
                    </Button>
                </DrawerTrigger>

                <DrawerContent
                    className="w-[calc(100%-2rem)] max-w-[600px] mx-auto rounded-t-2xl sm:rounded-2xl flex flex-col"
                    style={{ maxHeight: "90dvh" }}
                >
                    <DrawerHeader className="text-left pb-2 shrink-0">
                        <DrawerTitle>Выберите период</DrawerTitle>
                    </DrawerHeader>

                    <div className="flex-1 overflow-y-auto overflow-x-auto p-2 flex flex-col items-center">
                        {calendar}
                    </div>

                    <DrawerFooter className="pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] flex-row gap-3 shrink-0 border-t">
                        <Button
                            variant="outline"
                            className="w-1/3 active:scale-95 transition-transform"
                            onClick={handleClear}
                        >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Очистить
                        </Button>
                        <Button
                            className="w-2/3 active:scale-95 transition-transform"
                            onClick={handleApply}
                            disabled={!hasSelection}
                        >
                            Применить
                        </Button>
                    </DrawerFooter>
                </DrawerContent>
            </Drawer>
        );
    }

    return (
        <Popover open={open} onOpenChange={handleOpenChange} modal={false}>
            <PopoverTrigger asChild>
                <Button variant="ghost" className={triggerClasses}>
                    {triggerContent}
                </Button>
            </PopoverTrigger>

            <PopoverContent className="w-auto p-0 max-h-[85vh] overflow-y-auto" align="start">
                <div className="p-3 px-4">{calendar}</div>

                <div className="border-t p-3 flex gap-2">
                    <Button variant="outline" className="w-1/3" onClick={handleClear}>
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