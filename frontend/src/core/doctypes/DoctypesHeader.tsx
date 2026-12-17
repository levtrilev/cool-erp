// frontend/src/core/doctypes/DoctypesHeader.tsx
import { Input } from "@/components/ui/input";
import { Search, FileType2, Network, ListFilter } from "lucide-react";
import { DocumentHeader } from "@/lib/reusable/DocumentHeader";
import { FilterField } from "@/lib/reusable/FilterField";
import {
    ReferenceSelect,
    type ReferenceItem,
} from "@/lib/reusable/ReferenceSelect";
import { getDomainsDomainsGet } from "@/api/generated/domains/domains";
import type { DomainResponseSchema } from "@/api/generated/coolERP.schemas";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

// ✅ Эталон классов для Input внутри FilterField (гайд п.4)
const FILTER_INPUT_CLASS =
    "border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm text-muted-foreground w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors outline-none";

// ✅ Эталон классов для SelectTrigger внутри FilterField (гайд п.4)
const FILTER_SELECT_TRIGGER_CLASS =
    "border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm w-full text-muted-foreground hover:text-foreground group-hover:text-foreground group-focus-within:text-foreground transition-colors [&>span]:truncate";

// ✅ Эталон классов для ReferenceSelect.triggerClassName (гайд п.4)
const FILTER_REFERENCE_TRIGGER_CLASS =
    "border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors";

interface DoctypesHeaderProps {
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
    domainIdFilter?: string;
    onDomainIdFilterChange: (value: string | undefined) => void;
    statusFilter?: string;
    onStatusFilterChange: (value: string | undefined) => void;
}

export const DoctypesHeader = ({
    searchInput,
    onSearchInputChange,
    total,
    isLoading,
    onRefresh,
    onCreate,
    activeFiltersCount = 0,
    onResetFilters,
    onResetWidths,
    isMobile,
    filtersOpen,
    onToggleFilters,
    domainIdFilter,
    onDomainIdFilterChange,
    statusFilter,
    onStatusFilterChange,
}: DoctypesHeaderProps) => {
    return (
        <DocumentHeader
            icon={FileType2}
            title="Типы документов"
            total={total}
            isLoading={isLoading}
            onRefresh={onRefresh}
            onCreate={onCreate}
            createLabel="Создать тип документа"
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
                    placeholder="Поиск по имени или коду..."
                    className={FILTER_INPUT_CLASS}
                />
            </FilterField>

            <FilterField
                icon={Network}
                hasValue={!!domainIdFilter}
                onClear={() => onDomainIdFilterChange(undefined)}
                widthClass="lg:w-[240px]"
            >
                <ReferenceSelect
                    fetchFn={async (params) => {
                        const response = await getDomainsDomainsGet(params);
                        const items: ReferenceItem[] = (response?.data?.items ?? []).map(
                            (t: DomainResponseSchema) => ({ id: t.id, name: t.name }),
                        );
                        return { items, total: response?.data?.total ?? 0 };
                    }}
                    queryKey={["domains-for-doctypes-filter"]}
                    value={domainIdFilter || ""}
                    onValueChange={(value) =>
                        onDomainIdFilterChange(value || undefined)
                    }
                    placeholder="Все домены"
                    heading="Выберите домен"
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
                        <SelectItem value="true">Активен</SelectItem>
                        <SelectItem value="false">Приостановлен</SelectItem>
                    </SelectContent>
                </Select>
            </FilterField>
        </DocumentHeader>
    );
};