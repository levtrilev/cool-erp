// frontend/src/core/sections/SectionsHeader.tsx
import { Input } from "@/components/ui/input";
import { Search, FolderOpen, Shapes, Landmark } from "lucide-react";
import { DocumentHeader } from "@/lib/reusable/DocumentHeader";
import { FilterField } from "@/lib/reusable/FilterField";
import {
    ReferenceSelect,
    type ReferenceItem,
} from "@/lib/reusable/ReferenceSelect";
import { readTenantsTenantsGet } from "@/api/generated/tenants/tenants";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

interface SectionsHeaderProps {
    searchInput: string;
    onSearchInputChange: (value: string) => void;
    total: number;
    isLoading: boolean;
    onRefresh: () => void;
    onCreate: () => void;
    canManageSections: boolean;
    activeFiltersCount?: number;
    onResetFilters?: () => void;
    onResetWidths?: () => void;
    sectionTypeFilter?: string;
    onSectionTypeFilterChange: (value: string | undefined) => void;
    organizationIdFilter?: string;
    onOrganizationIdFilterChange: (value: string | undefined) => void;
    isMobile: boolean;
    filtersOpen: boolean;
    onToggleFilters: () => void;
}

// ✅ Эталон классов для Input внутри FilterField (гайд п.4)
const FILTER_INPUT_CLASS =
    "border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm text-muted-foreground w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors outline-none";

// ✅ Эталон классов для SelectTrigger внутри FilterField (гайд п.4)
const FILTER_SELECT_TRIGGER_CLASS =
    "border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm w-full text-muted-foreground hover:text-foreground group-hover:text-foreground group-focus-within:text-foreground transition-colors [&>span]:truncate";

// ✅ Эталон классов для ReferenceSelect.triggerClassName (гайд п.4)
const FILTER_REFERENCE_TRIGGER_CLASS =
    "border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors";

export const SectionsHeader = ({
    searchInput,
    onSearchInputChange,
    total,
    isLoading,
    onRefresh,
    onCreate,
    canManageSections,
    activeFiltersCount = 0,
    onResetFilters,
    onResetWidths,
    sectionTypeFilter,
    onSectionTypeFilterChange,
    organizationIdFilter,
    onOrganizationIdFilterChange,
    isMobile,
    filtersOpen,
    onToggleFilters,
}: SectionsHeaderProps) => {
    return (
        <DocumentHeader
            icon={FolderOpen}
            title="Разделы"
            total={total}
            isLoading={isLoading}
            onRefresh={onRefresh}
            onCreate={onCreate}
            createLabel="Создать раздел"
            hideCreate={!canManageSections}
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
                    placeholder="Поиск по названию..."
                    className={FILTER_INPUT_CLASS}
                />
            </FilterField>

            <FilterField
                icon={Shapes}
                hasValue={!!sectionTypeFilter}
                onClear={() => onSectionTypeFilterChange(undefined)}
                widthClass="lg:w-[290px]"
            >
                <Select
                    value={sectionTypeFilter ?? "all"}
                    onValueChange={(val) =>
                        onSectionTypeFilterChange(val === "all" ? undefined : val)
                    }
                >
                    <SelectTrigger className={FILTER_SELECT_TRIGGER_CLASS}>
                        <SelectValue placeholder="Все типы" />
                    </SelectTrigger>
                    <SelectContent className="min-w-[200px]">
                        <SelectItem value="all">Все типы</SelectItem>
                        <SelectItem value="platform">Общий (платформенный)</SelectItem>
                        <SelectItem value="tenant_default">
                            Общий для организации
                        </SelectItem>
                        <SelectItem value="custom">Произвольный</SelectItem>
                    </SelectContent>
                </Select>
            </FilterField>

            <FilterField
                icon={Landmark}
                hasValue={!!organizationIdFilter}
                onClear={() => onOrganizationIdFilterChange(undefined)}
                widthClass="lg:w-[300px]"
            >
                <ReferenceSelect
                    fetchFn={async (params) => {
                        const response = await readTenantsTenantsGet({
                            skip: params.skip,
                            limit: params.limit,
                            search: params.search,
                        });
                        const items: ReferenceItem[] = (response?.data?.items ?? []).map(
                            (t) => ({ id: t.id, name: t.name }),
                        );
                        return { items, total: response?.data?.total ?? 0 };
                    }}
                    queryKey={["tenants-for-sections-filter"]}
                    value={organizationIdFilter || ""}
                    onValueChange={(value) =>
                        onOrganizationIdFilterChange(value || undefined)
                    }
                    placeholder="Все организации"
                    heading="Выберите организацию"
                    triggerClassName={FILTER_REFERENCE_TRIGGER_CLASS}
                />
            </FilterField>
        </DocumentHeader>
    );
};