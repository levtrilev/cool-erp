import { Input } from "@/components/ui/input";
import { Search, User, Warehouse, FolderOpen } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { ReferenceSelect } from "@/lib/reusable/ReferenceSelect";
import { readUsersUsersGet } from "@/api/generated/users/users";
import { getSectionsSectionsGet } from "@/api/generated/sections/sections";
import { MobileCalendarDialog } from "@/lib/reusable/MobileCalendarDialog";
import { DesktopCalendarPopover } from "@/lib/reusable/DesktopCalendarPopover";
import { DocumentHeader } from "@/lib/reusable/DocumentHeader";
import { FilterField } from "@/lib/reusable/FilterField";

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
}

export const WarehousesHeader = (props: WarehousesHeaderProps) => {
    const { isMobile, dateRange, onDateRangeChange } = props;

    return (
        <DocumentHeader
            icon={Warehouse}
            title="Склады"
            total={props.total}
            isLoading={props.isLoading}
            onRefresh={props.onRefresh}
            onCreate={props.onCreate}
            createLabel="Создать склад"
            activeFiltersCount={props.activeFiltersCount}
            onResetFilters={props.onResetFilters}
            onResetWidths={props.onResetWidths}
            isMobile={isMobile}
            filtersOpen={props.filtersOpen}
            onToggleFilters={props.onToggleFilters}
        >
            <FilterField icon={Search} hasValue={!!props.searchInput} onClear={() => props.onSearchInputChange("")}>
                <Input
                    value={props.searchInput}
                    onChange={(e) => props.onSearchInputChange(e.target.value)}
                    placeholder="Поиск по названию..."
                    // ✅ Добавили group-hover:text-foreground и transition-colors
                    className="border-0 shadow-none focus-visible:ring-0 p-0 h-auto text-sm bg-transparent group-hover:text-foreground transition-colors placeholder:text-muted-foreground"
                />
            </FilterField>

            <FilterField icon={User} hasValue={!!props.authorIdFilter} onClear={() => props.onAuthorIdFilterChange(undefined)}>
                <ReferenceSelect
                    fetchFn={async (params) => {
                        const res = await readUsersUsersGet({ skip: params.skip, limit: params.limit, search: params.search });
                        return { items: (res?.data?.items ?? []).map((u: any) => ({ id: u.id, name: u.email, description: u.name })), total: res?.data?.total ?? 0 };
                    }}
                    queryKey={["users-for-warehouses-filter"]}
                    value={props.authorIdFilter || ""}
                    onValueChange={(v) => props.onAuthorIdFilterChange(v || undefined)}
                    placeholder="Все авторы"
                    heading="Выберите автора"
                    columns={[{ column: "description", label: "Имя" }]}
                    // ✅ Добавили group-hover:text-foreground и transition-colors
                    triggerClassName="border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full group-hover:text-foreground transition-colors"
                />
            </FilterField>

            <FilterField icon={FolderOpen} hasValue={!!props.sectionIdFilter} onClear={() => props.onSectionIdFilterChange(undefined)}>
                <ReferenceSelect
                    fetchFn={async (params) => {
                        const res = await getSectionsSectionsGet({ skip: params.skip, limit: params.limit, search: params.search });
                        return { items: (res?.data?.items ?? []).map((s: any) => ({ id: s.id, name: s.name })), total: res?.data?.total ?? 0 };
                    }}
                    queryKey={["sections-for-warehouses-filter"]}
                    value={props.sectionIdFilter || ""}
                    onValueChange={(v) => props.onSectionIdFilterChange(v || undefined)}
                    placeholder="Все разделы"
                    heading="Выберите раздел"
                    // ✅ Добавили group-hover:text-foreground и transition-colors
                    triggerClassName="border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full group-hover:text-foreground transition-colors"
                />
            </FilterField>

            {/* ✅ Дата обновления через FilterField */}
            <FilterField
                hasValue={!!dateRange?.from}
                onClear={() => onDateRangeChange(undefined)}
                widthClass="lg:w-[280px]"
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
                        triggerClassName="h-9 px-0 bg-transparent hover:bg-transparent text-sm flex items-center group-hover:text-foreground group-focus-within:text-foreground transition-colors"
                    />
                )}
            </FilterField>
        </DocumentHeader>
    );
};