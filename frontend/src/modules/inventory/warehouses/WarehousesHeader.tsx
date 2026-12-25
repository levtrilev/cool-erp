// frontend/src/modules/inventory/warehouses/WarehousesHeader.tsx
import { Input } from "@/components/ui/input";
import { Search, User, Warehouse, FolderOpen } from "lucide-react";
import type { DateRange } from "@/lib/reusable/DateRange";
import {
    ReferenceSelect,
    type ReferenceItem,
} from "@/lib/reusable/ReferenceSelect";
import { readUsersUsersGet } from "@/api/generated/users/users";
import { getSectionsSectionsGet } from "@/api/generated/sections/sections";
import { PeriodDatePicker } from "@/lib/reusable/PeriodDatePicker";
import { DocumentHeader } from "@/lib/reusable/DocumentTable/DocumentHeader";
import { FilterField } from "@/lib/reusable/DocumentTable/FilterField";
import { SORT_FILTER_COLUMNS, type ColumnId } from "./warehouses.constants";

// ✅ Эталон классов для Input внутри FilterField (гайд п.4)
const FILTER_INPUT_CLASS =
    "border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm text-muted-foreground w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors outline-none";

// ✅ Эталон классов для ReferenceSelect.triggerClassName (гайд п.4)
const FILTER_REFERENCE_TRIGGER_CLASS =
    "border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors";

interface WarehousesHeaderProps {
    searchInput: string;
    onSearchInputChange: (value: string) => void;
    total: number;
    isLoading: boolean;
    onRefresh: () => void;
    onCreate: () => void;
    activeFiltersCount?: number;
    onResetFilters?: () => void;
    onResetWidths?: () => void;
    authorIdFilter?: string;
    onAuthorIdFilterChange: (value: string | undefined) => void;
    sectionIdFilter?: string;
    onSectionIdFilterChange: (value: string | undefined) => void;
    dateRange?: DateRange;
    onDateRangeChange: (range: DateRange | undefined) => void;
    isMobile: boolean;
    filtersOpen: boolean;
    onToggleFilters: () => void;
    sortColumnId?: ColumnId | null;
    sortDirection?: "asc" | "desc" | null;
}

export const WarehousesHeader = ({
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
    authorIdFilter,
    onAuthorIdFilterChange,
    sectionIdFilter,
    onSectionIdFilterChange,
    dateRange,
    onDateRangeChange,
    isMobile,
    filtersOpen,
    onToggleFilters,
}: WarehousesHeaderProps) => {
    const sortLabel = sortColumnId
        ? SORT_FILTER_COLUMNS.find((c) => c.id === sortColumnId)?.label
        : undefined;
    return (
        <DocumentHeader
            icon={Warehouse}
            title="Склады"
            total={total}
            isLoading={isLoading}
            onRefresh={onRefresh}
            onCreate={onCreate}
            createLabel="Создать склад"
            activeFiltersCount={activeFiltersCount}
            onResetFilters={onResetFilters}
            onResetWidths={onResetWidths}
            isMobile={isMobile}
            filtersOpen={filtersOpen}
            onToggleFilters={onToggleFilters}
            sortLabel={sortLabel}
            sortDirection={sortDirection ?? undefined}
        >
            <FilterField
                icon={Search}
                hasValue={!!searchInput}
                onClear={() => onSearchInputChange("")}
            >
                <Input
                    value={searchInput}
                    onChange={(e) => onSearchInputChange(e.target.value)}
                    placeholder="Поиск по названию..."
                    className={FILTER_INPUT_CLASS}
                />
            </FilterField>

            <FilterField
                icon={User}
                hasValue={!!authorIdFilter}
                onClear={() => onAuthorIdFilterChange(undefined)}
            >
                <ReferenceSelect
                    fetchFn={async (params) => {
                        const res = await readUsersUsersGet({
                            skip: params.skip,
                            limit: params.limit,
                            search: params.search,
                        });
                        const items: ReferenceItem[] = (res?.data?.items ?? []).map(
                            (u) => ({ id: u.id, name: u.email, description: u.name }),
                        );
                        return { items, total: res?.data?.total ?? 0 };
                    }}
                    queryKey={["users-for-warehouses-filter"]}
                    value={authorIdFilter || ""}
                    onValueChange={(v) => onAuthorIdFilterChange(v || undefined)}
                    placeholder="Все авторы"
                    heading="Выберите автора"
                    columns={[{ column: "description", label: "Имя" }]}
                    triggerClassName={FILTER_REFERENCE_TRIGGER_CLASS}
                />
            </FilterField>

            <FilterField
                icon={FolderOpen}
                hasValue={!!sectionIdFilter}
                onClear={() => onSectionIdFilterChange(undefined)}
            >
                <ReferenceSelect
                    fetchFn={async (params) => {
                        const res = await getSectionsSectionsGet({
                            skip: params.skip,
                            limit: params.limit,
                            search: params.search,
                        });
                        const items: ReferenceItem[] = (res?.data?.items ?? []).map((s) => ({
                            id: s.id,
                            name: s.name,
                        }));
                        return { items, total: res?.data?.total ?? 0 };
                    }}
                    queryKey={["sections-for-warehouses-filter"]}
                    value={sectionIdFilter || ""}
                    onValueChange={(v) => onSectionIdFilterChange(v || undefined)}
                    placeholder="Все разделы"
                    heading="Выберите раздел"
                    triggerClassName={FILTER_REFERENCE_TRIGGER_CLASS}
                />
            </FilterField>

            <FilterField
                hasValue={!!dateRange?.from}
                onClear={() => onDateRangeChange(undefined)}
                widthClass="lg:w-[280px]"
            >
                <PeriodDatePicker
                    dateRange={dateRange}
                    onSelect={onDateRangeChange}
                    placeholder="Обновлено..."
                    triggerClassName="h-9 px-0 bg-transparent hover:bg-transparent text-sm flex items-center group-hover:text-foreground group-focus-within:text-foreground transition-colors"
                />
            </FilterField>
        </DocumentHeader>
    );
};