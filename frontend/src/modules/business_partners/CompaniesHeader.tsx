// frontend/src/modules/business_partners/companies/CompaniesHeader.tsx
import { Input } from "@/components/ui/input";
import { Search, Globe, ListFilter, Contact, FolderOpen } from "lucide-react";
import type { DateRange } from "react-day-picker";
import {
    ReferenceSelect,
    type ReferenceItem,
} from "@/lib/reusable/ReferenceSelect";
import { getSectionsSectionsGet } from "@/api/generated/sections/sections";
import { listRegionsReplicaBusinessPartnersRegionsReplicaGet } from "@/api/generated/business-partners-regions-replica/business-partners-regions-replica";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { MobileCalendarDialog } from "@/lib/reusable/MobileCalendarDialog";
import { DesktopCalendarPopover } from "@/lib/reusable/DesktopCalendarPopover";
import { DocumentHeader } from "@/lib/reusable/DocumentHeader";
import { FilterField } from "@/lib/reusable/FilterField";
import { COMPANY_STATUS_OPTIONS } from "./schemas";

// ✅ Эталон классов для Input внутри FilterField (гайд п.4)
const FILTER_INPUT_CLASS =
    "border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm text-muted-foreground w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors outline-none";

// ✅ Эталон классов для SelectTrigger внутри FilterField (гайд п.4)
const FILTER_SELECT_TRIGGER_CLASS =
    "border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm w-full text-muted-foreground hover:text-foreground group-hover:text-foreground group-focus-within:text-foreground transition-colors [&>span]:truncate";

// ✅ Эталон классов для ReferenceSelect.triggerClassName (гайд п.4)
const FILTER_REFERENCE_TRIGGER_CLASS =
    "border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors";

interface CompaniesHeaderProps {
    searchInput: string;
    onSearchInputChange: (value: string) => void;
    total: number;
    isLoading: boolean;
    onRefresh: () => void;
    onCreate: () => void;
    activeFiltersCount?: number;
    onResetFilters?: () => void;
    onResetWidths?: () => void;

    sectionIdFilter?: string;
    onSectionIdFilterChange: (value: string | undefined) => void;
    regionIdFilter?: string;
    onRegionIdFilterChange: (value: string | undefined) => void;
    statusFilter?: string;
    onStatusFilterChange: (value: string | undefined) => void;
    dateRange?: DateRange;
    onDateRangeChange: (range: DateRange | undefined) => void;

    isMobile: boolean;
    filtersOpen: boolean;
    onToggleFilters: () => void;
}

export const CompaniesHeader = ({
    searchInput,
    onSearchInputChange,
    total,
    isLoading,
    onRefresh,
    onCreate,
    activeFiltersCount = 0,
    onResetFilters,
    onResetWidths,
    sectionIdFilter,
    onSectionIdFilterChange,
    regionIdFilter,
    onRegionIdFilterChange,
    statusFilter,
    onStatusFilterChange,
    dateRange,
    onDateRangeChange,
    isMobile,
    filtersOpen,
    onToggleFilters,
}: CompaniesHeaderProps) => {
    return (
        <DocumentHeader
            icon={Contact}
            title="Контрагенты"
            total={total}
            isLoading={isLoading}
            onRefresh={onRefresh}
            onCreate={onCreate}
            createLabel="Создать контрагента"
            activeFiltersCount={activeFiltersCount}
            onResetFilters={onResetFilters}
            onResetWidths={onResetWidths}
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
                    placeholder="Поиск по названию и ИНН..."
                    className={FILTER_INPUT_CLASS}
                />
            </FilterField>

            <FilterField
                icon={FolderOpen}
                hasValue={!!sectionIdFilter}
                onClear={() => onSectionIdFilterChange(undefined)}
            >
                <ReferenceSelect
                    fetchFn={async (params) => {
                        const response = await getSectionsSectionsGet({
                            skip: params.skip,
                            limit: params.limit,
                            search: params.search,
                        });
                        const items: ReferenceItem[] = (response?.data?.items ?? []).map(
                            (s) => ({ id: s.id, name: s.name }),
                        );
                        return { items, total: response?.data?.total ?? 0 };
                    }}
                    queryKey={["sections-for-companies-filter"]}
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
                icon={Globe}
                hasValue={!!regionIdFilter}
                onClear={() => onRegionIdFilterChange(undefined)}
            >
                <ReferenceSelect
                    fetchFn={async (params) => {
                        const response =
                            await listRegionsReplicaBusinessPartnersRegionsReplicaGet({
                                skip: params.skip,
                                limit: params.limit,
                                search: params.search,
                            });
                        type ReplicaItem = {
                            region_id: string;
                            name: string;
                            capital?: string | null;
                            area?: string | null;
                        };
                        const items: ReferenceItem[] = (response?.data?.items ?? []).map(
                            (item: ReplicaItem) => ({
                                id: item.region_id,
                                name: item.name,
                                description: item.area ?? item.capital ?? undefined,
                            }),
                        );
                        return { items, total: response?.data?.total ?? 0 };
                    }}
                    queryKey={["business-partners", "regions-replica"]}
                    value={regionIdFilter || ""}
                    onValueChange={(value) =>
                        onRegionIdFilterChange(value || undefined)
                    }
                    placeholder="Все регионы"
                    heading="Выберите регион"
                    columns={[{ column: "description", label: "Область / округ" }]}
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
                        {COMPANY_STATUS_OPTIONS.map((opt) => (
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
                widthClass="col-span-2 lg:w-[260px]"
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
                        triggerClassName="h-9 w-full px-0 bg-transparent hover:bg-transparent text-sm flex items-center justify-start text-left group-hover:text-foreground group-focus-within:text-foreground transition-colors [&>svg]:ml-0"
                    />
                )}
            </FilterField>
        </DocumentHeader>
    );
};