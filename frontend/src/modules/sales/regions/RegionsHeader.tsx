// frontend/src/modules/sales/regions/RegionsHeader.tsx
import { Input } from "@/components/ui/input";
import { Search, Globe } from "lucide-react";
import { DocumentHeader } from "@/lib/reusable/DocumentTable/DocumentHeader";
import { FilterField } from "@/lib/reusable/DocumentTable/FilterField";
import { SORT_FILTER_COLUMNS, type ColumnId } from "./regions.constants";

interface RegionsHeaderProps {
    searchInput: string;
    onSearchInputChange: (value: string) => void;
    total: number;
    isLoading: boolean;
    onRefresh: () => void;
    onCreate: () => void;
    activeFiltersCount?: number;
    onResetFilters?: () => void;
    onResetWidths?: () => void;
    isMobile: boolean;
    filtersOpen: boolean;
    onToggleFilters: () => void;
    sortColumnId?: ColumnId | null;
    sortDirection?: "asc" | "desc" | null;
}

// ✅ Эталон классов для Input внутри FilterField (гайд п.4)
const FILTER_INPUT_CLASS =
    "border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm text-muted-foreground w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors outline-none";

export const RegionsHeader = ({
    searchInput,
    onSearchInputChange,
    total,
    isLoading,
    onRefresh,
    onCreate,
    activeFiltersCount = 0,
    onResetFilters,
    onResetWidths,
    sortColumnId,
    sortDirection,
    isMobile,
    filtersOpen,
    onToggleFilters,
}: RegionsHeaderProps) => {
    const sortLabel = sortColumnId
        ? SORT_FILTER_COLUMNS.find((c) => c.id === sortColumnId)?.label
        : undefined;
    return (
        <DocumentHeader
            icon={Globe}
            title="Регионы"
            total={total}
            isLoading={isLoading}
            onRefresh={onRefresh}
            onCreate={onCreate}
            createLabel="Создать регион"
            activeFiltersCount={activeFiltersCount}
            onResetFilters={onResetFilters}
            onResetWidths={onResetWidths}
            sortLabel={sortLabel}
            sortDirection={sortDirection ?? undefined}
            isMobile={isMobile}
            filtersOpen={filtersOpen}
            onToggleFilters={onToggleFilters}
        >
            <FilterField
                icon={Search}
                hasValue={!!searchInput}
                onClear={() => onSearchInputChange("")}
            >
                <Input
                    value={searchInput}
                    onChange={(e) => onSearchInputChange(e.target.value)}
                    placeholder="Поиск по названию региона..."
                    className={FILTER_INPUT_CLASS}
                />
            </FilterField>
        </DocumentHeader>
    );
};