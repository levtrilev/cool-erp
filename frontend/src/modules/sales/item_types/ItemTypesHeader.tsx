// frontend/src/modules/sales/item_types/ItemTypesHeader.tsx
import { Input } from "@/components/ui/input";
import { Search, ListFilter, Layers, Shapes, User, FolderOpen } from "lucide-react";
import { DocumentHeader } from "@/lib/reusable/DocumentHeader";
import { FilterField } from "@/lib/reusable/FilterField";
import { ReferenceSelect, type ReferenceItem } from "@/lib/reusable/ReferenceSelect";
import { MobileCalendarDialog } from "@/lib/reusable/MobileCalendarDialog";
import { DesktopCalendarPopover } from "@/lib/reusable/DesktopCalendarPopover";
import { readUsersUsersGet } from "@/api/generated/users/users";
import { getSectionsSectionsGet } from "@/api/generated/sections/sections";
import type { DateRange } from "react-day-picker";
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ITEM_CLASS_LABELS } from "./schemas";

const DOC_STATUS_OPTIONS = [
    { value: "draft", label: "Черновик" },
    { value: "pending", label: "На утверждении" },
    { value: "approved", label: "Утверждён" },
    { value: "active", label: "Действует" },
    { value: "archived", label: "Архив" },
];

interface ItemTypesHeaderProps {
    searchInput: string;
    onSearchInputChange: (value: string) => void;
    total: number;
    isLoading: boolean;
    onRefresh: () => void;
    onCreate: () => void;
    activeFiltersCount?: number;
    onResetFilters?: () => void;
    onResetWidths?: () => void;

    // Фильтры
    itemClassFilter?: string;
    onItemClassFilterChange: (value: string | undefined) => void;

    sectionIdFilter?: string;
    onSectionIdFilterChange: (value: string | undefined) => void;

    authorIdFilter?: string;
    onAuthorIdFilterChange: (value: string | undefined) => void;

    statusFilter?: string;
    onStatusFilterChange: (value: string | undefined) => void;

    dateRange?: DateRange;
    onDateRangeChange: (range: DateRange | undefined) => void;

    isMobile: boolean;
    filtersOpen: boolean;
    onToggleFilters: () => void;
}

export const ItemTypesHeader = ({
    searchInput, onSearchInputChange, total, isLoading, onRefresh, onCreate,
    activeFiltersCount = 0, onResetFilters, onResetWidths,
    itemClassFilter, onItemClassFilterChange,
    sectionIdFilter, onSectionIdFilterChange,
    authorIdFilter, onAuthorIdFilterChange,
    statusFilter, onStatusFilterChange,
    dateRange, onDateRangeChange,
    isMobile, filtersOpen, onToggleFilters,
}: ItemTypesHeaderProps) => {
    return (
        <DocumentHeader
            icon={Layers}
            title="Типы номенклатуры"
            total={total}
            isLoading={isLoading}
            onRefresh={onRefresh}
            onCreate={onCreate}
            createLabel="Создать тип"
            activeFiltersCount={activeFiltersCount}
            onResetFilters={onResetFilters}
            onResetWidths={onResetWidths}
            isMobile={isMobile}
            filtersOpen={filtersOpen}
            onToggleFilters={onToggleFilters}
        >
            {/* Поиск */}
            <FilterField
                icon={Search}
                hasValue={!!searchInput}
                onClear={() => onSearchInputChange("")}
            >
                <Input
                    value={searchInput}
                    onChange={(e) => onSearchInputChange(e.target.value)}
                    placeholder="Поиск по наименованию..."
                    className="border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 h-auto p-0 bg-transparent text-sm text-muted-foreground w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors outline-none"
                />
            </FilterField>

            {/* Тип (Класс) */}
            <FilterField
                icon={Shapes}
                hasValue={!!itemClassFilter}
                onClear={() => onItemClassFilterChange(undefined)}
                widthClass="lg:w-[220px]"
            >
                <Select
                    value={itemClassFilter || "all"}
                    onValueChange={(val) => onItemClassFilterChange(val === "all" ? undefined : val)}
                >
                    <SelectTrigger className="border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full text-muted-foreground hover:text-foreground group-hover:text-foreground group-focus-within:text-foreground transition-colors [&>span]:truncate">
                        <SelectValue placeholder="Все типы" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">Все типы</SelectItem>
                        {Object.entries(ITEM_CLASS_LABELS).map(([val, label]) => (
                            <SelectItem key={val} value={val}>{label}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </FilterField>

            {/* Раздел */}
            <FilterField
                icon={FolderOpen}
                hasValue={!!sectionIdFilter}
                onClear={() => onSectionIdFilterChange(undefined)}
                widthClass="lg:w-[280px]"
            >
                <ReferenceSelect
                    fetchFn={async (params) => {
                        const response = await getSectionsSectionsGet({
                            skip: params.skip,
                            limit: params.limit,
                            search: params.search,
                        });
                        const items: ReferenceItem[] = (response?.data?.items ?? []).map(
                            (s: any) => ({ id: s.id, name: s.name }),
                        );
                        return { items, total: response?.data?.total ?? 0 };
                    }}
                    queryKey={["sections-for-item-types-filter"]}
                    value={sectionIdFilter || ""}
                    onValueChange={(value) => onSectionIdFilterChange(value || undefined)}
                    placeholder="Все разделы"
                    heading="Выберите раздел"
                    triggerClassName="border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors"
                />
            </FilterField>

            {/* Автор */}
            <FilterField
                icon={User}
                hasValue={!!authorIdFilter}
                onClear={() => onAuthorIdFilterChange(undefined)}
                widthClass="lg:w-[280px]"
            >
                <ReferenceSelect
                    fetchFn={async (params) => {
                        const response = await readUsersUsersGet({
                            skip: params.skip,
                            limit: params.limit,
                            search: params.search,
                        });
                        const items: ReferenceItem[] = (response?.data?.items ?? []).map(
                            (u: any) => ({ id: u.id, name: u.email, description: u.name }),
                        );
                        return { items, total: response?.data?.total ?? 0 };
                    }}
                    queryKey={["users-for-item-types-filter"]}
                    value={authorIdFilter || ""}
                    onValueChange={(value) => onAuthorIdFilterChange(value || undefined)}
                    placeholder="Все авторы"
                    heading="Выберите автора"
                    columns={[{ column: "description", label: "Имя" }]}
                    triggerClassName="border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors"
                />
            </FilterField>

            {/* Статус */}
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
                    <SelectTrigger className="border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full text-muted-foreground hover:text-foreground group-hover:text-foreground group-focus-within:text-foreground transition-colors [&>span]:truncate">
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

            {/* Дата обновления */}
            <FilterField
                hasValue={!!dateRange?.from}
                onClear={() => onDateRangeChange(undefined)}
                widthClass="lg:w-[270px]"
            >
                {isMobile ? (
                    <MobileCalendarDialog
                        dateRange={dateRange}
                        onSelect={onDateRangeChange}
                        placeholder="Обновлено..."
                    />
                ) : (
                    <DesktopCalendarPopover
                        dateRange={dateRange}
                        onSelect={onDateRangeChange}
                        placeholder="Обновлено..."
                        triggerClassName="h-9 px-0 bg-transparent hover:bg-transparent text-sm flex items-center group-hover:text-foreground group-focus-within:text-foreground transition-colors truncate w-full"
                    />
                )}
            </FilterField>
        </DocumentHeader>
    );
};