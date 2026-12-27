// frontend/src/lib/reusable/DocumentHeader.tsx
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Plus, RefreshCw, X, RotateCcw, Filter, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { withTooltip } from "@/lib/reusable/withTooltip";
import { TooltipProvider } from "@/components/ui/tooltip";

export interface DocumentHeaderProps {
    icon: LucideIcon;
    title: string;
    total: number;
    isLoading: boolean;
    onRefresh: () => void;
    onCreate: () => void;
    createLabel: string;
    /** ✅ Скрыть кнопку создания (например, если нет прав) */
    hideCreate?: boolean;
    /** ✅ Скрыть кнопку сброса ширины колонок (для read-only модулей) */
    hideWidths?: boolean;
    activeFiltersCount?: number;
    onResetFilters?: () => void;
    onResetWidths?: () => void;
    isMobile: boolean;
    filtersOpen: boolean;
    onToggleFilters: () => void;
    /** Слот для бизнес-фильтров (SearchInput, AuthorFilter и т.д.) */
    children: ReactNode;
    sortLabel?: string;
    sortDirection?: "asc" | "desc";
}

export const DocumentHeader = ({
    icon: Icon,
    title,
    total,
    isLoading,
    onRefresh,
    onCreate,
    createLabel,
    hideCreate = false,
    hideWidths = false, // ✅ Новый флаг
    activeFiltersCount = 0,
    onResetFilters,
    onResetWidths,
    filtersOpen,
    onToggleFilters,
    children,
    sortLabel,
    sortDirection,
}: DocumentHeaderProps) => {
    return (
        <div className="flex flex-col gap-4 shrink-0">
            {/* Верхняя строка: Заголовок + Кнопки */}
            <div className="flex justify-between items-center gap-4 flex-wrap">
                <div className="flex items-center gap-4 flex-wrap">
                    <div className="flex items-center gap-2">
                        <Icon className="h-7 w-7 text-primary" />
                        <h1 className="text-2xl font-bold">{title}</h1>
                    </div>
                    <div className="hidden md:block text-sm text-muted-foreground">
                        Всего записей: {total}
                    </div>
                </div>

                <div className="flex gap-2 w-full sm:w-auto justify-end flex-wrap items-center">
                    {/* ✅ Бейдж активной сортировки */}
                    {sortLabel && (
                        <div className="hidden lg:flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/60 px-2.5 py-1.5 rounded-md border">
                            <span>Сортировка:</span>
                            <span className="font-semibold text-foreground flex items-center gap-1">
                                {sortLabel}
                                <span aria-hidden>
                                    {sortDirection === "asc" ? "↑" : "↓"}
                                </span>
                            </span>
                        </div>
                    )}

                    {/* ✅ Сброс (десктоп): показываем, если есть фильтры ИЛИ сортировка */}
                    {(activeFiltersCount > 0 || !!sortLabel) && onResetFilters && (
                        <div className="hidden lg:flex items-center gap-2">
                            {activeFiltersCount > 0 && (
                                <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/60 px-2.5 py-1.5 rounded-md border">
                                    <span>Фильтров:</span>
                                    <span className="font-semibold text-foreground">{activeFiltersCount}</span>
                                </div>
                            )}
                            <TooltipProvider>
                                {withTooltip(
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={onResetFilters}
                                        className="text-muted-foreground hover:text-foreground h-9 px-2"
                                    >
                                        <X className="h-4 w-4 mr-1" /> Сбросить
                                    </Button>,
                                    "Сбросить все фильтры и сортировку",
                                )}
                            </TooltipProvider>
                        </div>
                    )}

                    {/* ✅ Кнопка "Ширина" скрывается флагом hideWidths */}
                    {!hideWidths && onResetWidths && (
                        <TooltipProvider>
                            {withTooltip(
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={onResetWidths}
                                    className="h-9 hidden lg:flex"
                                >
                                    <RotateCcw className="h-4 w-4 mr-2" />
                                    Ширина
                                </Button>,
                                "Сбросить ширину колонок",
                            )}
                        </TooltipProvider>
                    )}

                    <Button onClick={onRefresh} variant="outline">
                        <RefreshCw className={`h-4 w-4 mr-2 ${isLoading ? "animate-spin" : ""}`} />
                        Обновить
                    </Button>

                    {/* ✅ Кнопка создания скрывается флагом hideCreate */}
                    {!hideCreate && (
                        <Button onClick={onCreate}>
                            <Plus className="h-4 w-4 mr-2" />
                            {createLabel}
                        </Button>
                    )}
                </div>
            </div>

            {/* Мобилка: компактная кнопка-триггер */}
            <div className="lg:hidden shrink-0">
                <Button
                    variant="outline"
                    className="w-full justify-between h-10"
                    onClick={onToggleFilters}
                >
                    <span className="flex items-center gap-2">
                        <Filter className="h-4 w-4" />
                        Фильтры
                        {activeFiltersCount > 0 && (
                            <span className="bg-primary text-primary-foreground text-[10px] rounded-full px-1.5 py-0.5 leading-none">
                                {activeFiltersCount}
                            </span>
                        )}
                    </span>
                    <ChevronDown className={`h-4 w-4 transition-transform ${filtersOpen ? "rotate-180" : ""}`} />
                </Button>
            </div>

            {/* Блок фильтров (слот для children) */}
            <div
                className={`bg-muted/40 border rounded-lg p-3 shadow-sm shrink-0 grid grid-cols-2 gap-2 lg:flex lg:flex-wrap lg:gap-3 lg:items-center ${filtersOpen ? "grid" : "hidden"} lg:flex`}
            >
                {children}

                {/* Сброс для мобилки — только фильтры (сортировка на мобилке не управляется) */}
                <div className="col-span-2 lg:hidden mt-2">
                    {activeFiltersCount > 0 && onResetFilters && (
                        <Button
                            variant="outline"
                            className="w-full h-10"
                            onClick={onResetFilters}
                        >
                            <X className="h-4 w-4 mr-2" /> Сбросить все фильтры
                        </Button>
                    )}
                </div>
            </div>
        </div>
    );
};