// frontend/src/lib/reusable/SingleDatePicker.tsx
import { useState } from "react";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import { fromIsoDate, toIsoDate } from "@/lib/reusable/DateRange";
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
import { CalendarIcon, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/components/hooks/useMediaQuery";

interface SingleDatePickerProps {
    value?: string;
    onChange: (value: string | undefined) => void;
    placeholder?: string;
    disabled?: boolean;
    id?: string;
}

export function SingleDatePicker({
    value,
    onChange,
    placeholder = "Выберите дату",
    disabled = false,
    id,
}: SingleDatePickerProps) {
    const isMobile = useMediaQuery("(max-width: 1023px)");
    const [open, setOpen] = useState(false);

    const date = fromIsoDate(value);

    // ✅ Общий обработчик для снятия фокуса и управления состоянием
    const handleOpenChange = (isOpen: boolean) => {
        setOpen(isOpen);
        if (isOpen) {
            if (document.activeElement instanceof HTMLElement) {
                document.activeElement.blur();
            }
        }
    };

    const handleSelect = (selectedDate: Date | undefined) => {
        if (selectedDate) {
            onChange(toIsoDate(selectedDate));
        } else {
            onChange(undefined);
        }
        setOpen(false); // Закрываем календарь после выбора
    };

    const handleClear = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        onChange(undefined);
        setOpen(false);
    };

    // ✅ Только календарь без кнопки (кнопка будет в футере)
    const CalendarOnly = (
        <Calendar
            mode="single"
            selected={date}
            onSelect={handleSelect}
            defaultMonth={date}
            locale={ru}
            className="[--cell-size:2rem] [&_.rdp-month]:w-full [&_.rdp-table]:w-full [&_.rdp-head_cell]:w-7 [&_.rdp-head_cell]:text-[0.65rem] [&_.rdp-cell]:w-7 [&_.rdp-cell]:h-7 [&_.rdp-cell]:p-0.5 [&_.rdp-day]:w-7 [&_.rdp-day]:h-7 [&_.rdp-day]:text-[0.7rem] [&_.rdp-caption_label]:text-xs [&_.rdp-caption_label]:font-medium [&_.rdp-month_caption]:mb-1 [&_.rdp-months]:gap-4 [&_.rdp-row]:gap-0.5"
        />
    );

    const containerClasses = "flex items-center w-full border rounded-md bg-background h-9 px-2 focus-within:ring-1 focus-within:ring-ring";

    const triggerButtonClasses = cn(
        "flex-1 flex items-center justify-start text-left text-sm font-normal bg-transparent px-1 outline-none truncate",
        disabled ? "cursor-not-allowed opacity-50" : "hover:bg-transparent",
        !date && "text-muted-foreground"
    );

    if (isMobile) {
        return (
            <div className={containerClasses}>
                {/* ✅ Убрали modal={false}, вернули стандартное закрытие по клику вне */}
                <Drawer open={open} onOpenChange={handleOpenChange}>
                    <DrawerTrigger asChild>
                        <button type="button" id={id} disabled={disabled} className={triggerButtonClasses}>
                            <CalendarIcon className="mr-2 h-4 w-4 shrink-0" />
                            {date ? format(date, "dd.MM.yyyy", { locale: ru }) : placeholder}
                        </button>
                    </DrawerTrigger>

                    <DrawerContent
                        className="w-[calc(100%-2rem)] max-w-[340px] mx-auto rounded-t-2xl sm:rounded-2xl flex flex-col"
                        style={{ maxHeight: '90dvh' }}
                    >
                        <DrawerHeader className="text-left pb-2 shrink-0">
                            <DrawerTitle>Выберите дату</DrawerTitle>
                        </DrawerHeader>

                        <div className="flex-1 overflow-y-auto px-4 flex flex-col items-center">
                            {CalendarOnly}
                        </div>

                        <DrawerFooter className="pt-2 pb-4 shrink-0 flex flex-col items-center">
                            <Button
                                variant="outline"
                                className="w-full max-w-[210px] h-10"
                                onClick={() => handleSelect(new Date())}
                            >
                                Сегодня
                            </Button>
                        </DrawerFooter>
                    </DrawerContent>
                </Drawer>

                {date && !disabled && (
                    <button
                        type="button"
                        onClick={handleClear}
                        className="ml-2 p-1 text-muted-foreground hover:text-foreground shrink-0"
                        title="Очистить дату"
                    >
                        <X className="h-4 w-4" />
                    </button>
                )}
            </div>
        );
    }

    // ДЕСКТОП
    return (
        <div className={containerClasses}>
            {/* ✅ Добавили modal={false} и handleOpenChange */}
            <Popover open={open} onOpenChange={handleOpenChange} modal={false}>
                <PopoverTrigger asChild>
                    <button type="button" id={id} disabled={disabled} className={triggerButtonClasses}>
                        <CalendarIcon className="mr-2 h-4 w-4 shrink-0" />
                        {date ? format(date, "dd.MM.yyyy", { locale: ru }) : placeholder}
                    </button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                    <div className="p-3 flex flex-col">
                        {CalendarOnly}
                        <div className="border-t mt-2 pt-2">
                            <Button
                                variant="ghost"
                                size="sm"
                                className="w-full text-xs h-8 hover:bg-accent"
                                onClick={() => handleSelect(new Date())}
                            >
                                Сегодня
                            </Button>
                        </div>
                    </div>
                </PopoverContent>
            </Popover>

            {date && !disabled && (
                <button
                    type="button"
                    onClick={handleClear}
                    className="ml-2 p-1 text-muted-foreground hover:text-foreground shrink-0"
                    title="Очистить дату"
                >
                    <X className="h-4 w-4" />
                </button>
            )}
        </div>
    );
}