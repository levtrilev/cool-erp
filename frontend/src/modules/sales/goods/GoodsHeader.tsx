// frontend/src/modules/sales/goods/GoodsHeader.tsx
import { Input } from "@/components/ui/input";
import {
    Search,
    User,
    FolderOpen,
    Package,
    Layers,
    ListFilter,
} from "lucide-react";
import type { DateRange } from "@/lib/reusable/DateRange";
import { ReferenceSelect } from "@/lib/reusable/ReferenceSelect";
import { readUsersUsersGet } from "@/api/generated/users/users";
import { getSectionsSectionsGet } from "@/api/generated/sections/sections";
import { getSalesItemTypesSalesItemTypesGet } from "@/api/generated/sales-item-types/sales-item-types";
import { PeriodDatePicker } from "@/lib/reusable/PeriodDatePicker";
import { DocumentHeader } from "@/lib/reusable/DocumentTable/DocumentHeader";
import { FilterField } from "@/lib/reusable/DocumentTable/FilterField";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { DOC_STATUS_LABELS } from "./schemas";
import { SORT_FILTER_COLUMNS, type ColumnId } from "./goods.constants";

// ✅ Эталон классов для Input внутри FilterField (гайд п.4)
const FILTER_INPUT_CLASS =
    "border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm text-muted-foreground w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors outline-none";

// ✅ Эталон классов для SelectTrigger внутри FilterField (гайд п.4)
const FILTER_SELECT_TRIGGER_CLASS =
    "border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm w-full text-muted-foreground hover:text-foreground group-hover:text-foreground group-focus-within:text-foreground transition-colors [&>span]:truncate";

// ✅ Эталон классов для ReferenceSelect.triggerClassName (гайд п.4)
const FILTER_REFERENCE_TRIGGER_CLASS =
    "border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors";

// ✅ Производим от DOC_STATUS_LABELS — не дублируем (гайд п.9)
const DOC_STATUS_OPTIONS: ReadonlyArray<{ value: string; label: string }> =
    Object.entries(DOC_STATUS_LABELS).map(([value, label]) => ({
        value,
        label,
    }));

// ✅ Стабильные fetchFn (гайд п.4, v2.6) — module-level, ссылка не меняется
async function fetchItemTypes(params: { skip: number; limit: number; search?: string }) {
    const response = await getSalesItemTypesSalesItemTypesGet({
        skip: params.skip,
        limit: params.limit,
        search: params.search,
    });
    return {
        items: (response?.data?.items ?? []).map((t) => ({ id: t.id, name: t.name })),
        total: response?.data?.total ?? 0,
    };
}

async function fetchUsers(params: { skip: number; limit: number; search?: string }) {
    const response = await readUsersUsersGet({
        skip: params.skip,
        limit: params.limit,
        search: params.search,
    });
    return {
        items: (response?.data?.items ?? []).map((u) => ({
            id: u.id,
            name: u.email,
            description: u.name,
        })),
        total: response?.data?.total ?? 0,
    };
}

async function fetchSections(params: { skip: number; limit: number; search?: string }) {
    const response = await getSectionsSectionsGet({
        skip: params.skip,
        limit: params.limit,
        search: params.search,
    });
    return {
        items: (response?.data?.items ?? []).map((s) => ({ id: s.id, name: s.name })),
        total: response?.data?.total ?? 0,
    };
}

interface GoodsHeaderProps {
    searchInput: string;
    onSearchInputChange: (value: string) => void;
    total: number;
    isLoading: boolean;
    onRefresh: () => void;
    onCreate: () => void;
    activeFiltersCount?: number;
    onResetFilters?: () => void;
    onResetWidths?: () => void;
    sortColumnId?: ColumnId | null;
    sortDirection?: "asc" | "desc" | null;
    itemTypeIdFilter?: string;
    onItemTypeIdFilterChange: (value: string | undefined) => void;
    authorIdFilter?: string;
    onAuthorIdFilterChange: (value: string | undefined) => void;
    sectionIdFilter?: string;
    onSectionIdFilterChange: (value: string | undefined) => void;
    statusFilter?: string;
    onStatusFilterChange: (value: string | undefined) => void;
    dateRange?: DateRange;
    onDateRangeChange: (range: DateRange | undefined) => void;

    isMobile: boolean;
    filtersOpen: boolean;
    onToggleFilters: () => void;
}

export const GoodsHeader = ({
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
    itemTypeIdFilter,
    onItemTypeIdFilterChange,
    authorIdFilter,
    onAuthorIdFilterChange,
    sectionIdFilter,
    onSectionIdFilterChange,
    statusFilter,
    onStatusFilterChange,
    dateRange,
    onDateRangeChange,
    isMobile,
    filtersOpen,
    onToggleFilters,
}: GoodsHeaderProps) => {
    const sortLabel = sortColumnId
        ? SORT_FILTER_COLUMNS.find((c) => c.id === sortColumnId)?.label
        : undefined;
    return (
        <DocumentHeader
            icon={Package}
            title="Товары"
            total={total}
            isLoading={isLoading}
            onRefresh={onRefresh}
            onCreate={onCreate}
            createLabel="Создать товар"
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
                    placeholder="Поиск по названию, описанию, номеру..."
                    className={FILTER_INPUT_CLASS}
                />
            </FilterField>

            <FilterField
                icon={Layers}
                hasValue={!!itemTypeIdFilter}
                onClear={() => onItemTypeIdFilterChange(undefined)}
                widthClass="lg:w-[220px]"
            >
                <ReferenceSelect
                    fetchFn={fetchItemTypes}
                    queryKey={["sales-item-types-for-goods-filter"]}
                    value={itemTypeIdFilter || ""}
                    onValueChange={(value) =>
                        onItemTypeIdFilterChange(value || undefined)
                    }
                    placeholder="Все типы"
                    heading="Выберите тип номенклатуры"
                    triggerClassName={FILTER_REFERENCE_TRIGGER_CLASS}
                />
            </FilterField>

            <FilterField
                icon={User}
                hasValue={!!authorIdFilter}
                onClear={() => onAuthorIdFilterChange(undefined)}
                widthClass="lg:w-[220px]"
            >
                <ReferenceSelect
                    fetchFn={fetchUsers}
                    queryKey={["users-for-goods-filter"]}
                    value={authorIdFilter || ""}
                    onValueChange={(value) =>
                        onAuthorIdFilterChange(value || undefined)
                    }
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
                widthClass="lg:w-[220px]"
            >
                <ReferenceSelect
                    fetchFn={fetchSections}
                    queryKey={["sections-for-goods-filter"]}
                    value={sectionIdFilter || ""}
                    onValueChange={(value) =>
                        onSectionIdFilterChange(value || undefined)
                    }
                    placeholder="Все разделы"
                    heading="Выберите раздел"
                    triggerClassName={FILTER_REFERENCE_TRIGGER_CLASS}
                />
            </FilterField>

            <FilterField
                icon={ListFilter}
                hasValue={!!statusFilter}
                onClear={() => onStatusFilterChange(undefined)}
                widthClass="lg:w-[220px]"
            >
                <Select
                    value={statusFilter || "all"}
                    onValueChange={(val) =>
                        onStatusFilterChange(val === "all" ? undefined : val)
                    }
                >
                    <SelectTrigger className={FILTER_SELECT_TRIGGER_CLASS}>
                        <SelectValue placeholder="Все статусы" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">Все статусы</SelectItem>
                        {DOC_STATUS_OPTIONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>
                                {opt.label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </FilterField>

            <FilterField
                hasValue={!!dateRange?.from}
                onClear={() => onDateRangeChange(undefined)}
                widthClass="lg:w-[240px]"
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