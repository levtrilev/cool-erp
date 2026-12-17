// frontend/src/lib/reusable/MobileReferenceSelect.tsx
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
    Check,
    ChevronsUpDown,
    Loader2,
    Search,
    X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    Drawer,
    DrawerContent,
    DrawerHeader,
    DrawerTitle,
    DrawerTrigger,
    DrawerClose,
} from "@/components/ui/drawer";
import type { ReferenceItem, ReferenceSelectProps } from "./ReferenceSelect";

export function MobileReferenceSelect<T extends ReferenceItem>({
    fetchFn,
    queryKey,
    value,
    onValueChange,
    placeholder = "Выберите...",
    disabled = false,
    limit = 50, // Увеличили лимит, чтобы не делать пагинацию
    selectedLabel,
    heading,
    columns,
    triggerClassName,
}: ReferenceSelectProps<T>) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");

    // Загружаем сразу 50 элементов. Если нужно больше, можно добавить кнопку "Загрузить еще".
    const { data, isLoading } = useQuery({
        queryKey: [...queryKey, search],
        queryFn: () => fetchFn({ skip: 0, limit, search: search || undefined }),
        staleTime: 5 * 60 * 1000,
        enabled: open,
    });

    const items = useMemo(() => data?.items ?? [], [data?.items]);

    const handleOpenChange = (isOpen: boolean) => {
        setOpen(isOpen);
        if (isOpen) {
            if (document.activeElement instanceof HTMLElement) {
                document.activeElement.blur();
            }
            setSearch("");
        }
    };

    const handleSelect = (itemId: string) => {
        onValueChange(itemId);
        setOpen(false);
    };

    const handleClear = (e: React.MouseEvent) => {
        e.stopPropagation();
        onValueChange("");
    };

    const displayLabel = useMemo(() => {
        if (value) {
            const found = items.find((item) => item.id === value);
            if (found) return found.name;
            if (selectedLabel) return selectedLabel;
        }
        return placeholder;
    }, [value, items, selectedLabel, placeholder]);

    return (
        <Drawer open={open} onOpenChange={handleOpenChange}>
            <DrawerTrigger asChild>
                <Button
                    variant="outline"
                    role="combobox"
                    className={cn(
                        "w-full justify-between font-normal px-3",
                        triggerClassName
                    )}
                    disabled={disabled}
                >
                    <span className={cn("truncate", !value && "text-muted-foreground")}>
                        {displayLabel}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                        {value && (
                            <X
                                className="h-3 w-3 text-muted-foreground hover:text-foreground cursor-pointer"
                                onClick={handleClear}
                            />
                        )}
                        <ChevronsUpDown className="h-4 w-4 opacity-50" />
                    </div>
                </Button>
            </DrawerTrigger>

            <DrawerContent className="h-[75vh] max-h-[75vh] flex flex-col bg-background">
                <DrawerHeader className="shrink-0 border-b pb-3 px-4">
                    <DrawerTitle className="text-lg font-semibold text-left">
                        {heading || placeholder}
                    </DrawerTitle>
                </DrawerHeader>

                <div className="px-4 py-3 shrink-0">
                    <div className="relative">
                        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input
                            placeholder="Поиск..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="pl-9 h-10 bg-muted/50 border-0 focus-visible:ring-1"
                        />
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto px-4 py-2 space-y-1">
                    {isLoading ? (
                        <div className="flex justify-center py-8">
                            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                        </div>
                    ) : items.length === 0 ? (
                        <p className="text-center text-muted-foreground py-8">Ничего не найдено</p>
                    ) : (
                        items.map((item) => {
                            const isSelected = value === item.id;
                            return (
                                <div
                                    key={item.id}
                                    className={cn(
                                        "flex items-start gap-3 p-3 rounded-xl border border-transparent transition-all",
                                        isSelected
                                            ? "bg-primary/5 border-primary/20"
                                            : "hover:bg-muted active:bg-muted/80 cursor-pointer"
                                    )}
                                    onClick={() => handleSelect(item.id)}
                                >
                                    <div className="mt-0.5 shrink-0">
                                        {isSelected ? (
                                            <div className="h-5 w-5 rounded-full bg-primary flex items-center justify-center">
                                                <Check className="h-3 w-3 text-primary-foreground" />
                                            </div>
                                        ) : (
                                            <div className="h-5 w-5 rounded-full border-2 border-muted-foreground/30" />
                                        )}
                                    </div>
                                    <div className="flex flex-col min-w-0">
                                        <span className="font-medium text-sm text-foreground truncate">
                                            {item.name}
                                        </span>
                                        {columns?.map((col) => (
                                            <span
                                                key={col.column}
                                                className="text-xs text-muted-foreground mt-1 line-clamp-2"
                                            >
                                                {col.label}:{" "}
                                                {item[col.column] != null ? String(item[col.column]) : "—"}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>

                <div className="shrink-0 border-t p-4 bg-muted/20 pb-[max(1rem,env(safe-area-inset-bottom))]">
                    <DrawerClose asChild>
                        <Button variant="outline" className="w-full h-11 rounded-xl">
                            Закрыть
                        </Button>
                    </DrawerClose>
                </div>
            </DrawerContent>
        </Drawer>
    );
}