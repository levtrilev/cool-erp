// frontend/src/core/tenants/TenantsHeader.tsx
import { Input } from "@/components/ui/input";
import { Search, Landmark, ListFilter } from "lucide-react";
import { DocumentHeader } from "@/lib/reusable/DocumentHeader";
import { FilterField } from "@/lib/reusable/FilterField";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

interface TenantsHeaderProps {
    searchInput: string;
    onSearchInputChange: (value: string) => void;
    total: number;
    isLoading: boolean;
    onRefresh: () => void;
    onCreate: () => void;
    activeFiltersCount?: number;
    onResetFilters?: () => void;
    onResetWidths?: () => void;
    statusFilter?: "active" | "inactive";
    onStatusFilterChange: (value: "active" | "inactive" | undefined) => void;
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

export const TenantsHeader = ({
    searchInput,
    onSearchInputChange,
    total,
    isLoading,
    onRefresh,
    onCreate,
    activeFiltersCount = 0,
    onResetFilters,
    onResetWidths,
    statusFilter,
    onStatusFilterChange,
    isMobile,
    filtersOpen,
    onToggleFilters,
}: TenantsHeaderProps) => {
    return (
        <DocumentHeader
            icon={Landmark}
            title="Организации"
            total={total}
            isLoading={isLoading}
            onRefresh={onRefresh}
            onCreate={onCreate}
            createLabel="Создать организацию"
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
                icon={ListFilter}
                hasValue={!!statusFilter}
                onClear={() => onStatusFilterChange(undefined)}
                widthClass="lg:w-[220px]"
            >
                <Select
                    value={statusFilter ?? "all"}
                    onValueChange={(val) =>
                        onStatusFilterChange(
                            val === "all" ? undefined : (val as "active" | "inactive"),
                        )
                    }
                >
                    <SelectTrigger className={FILTER_SELECT_TRIGGER_CLASS}>
                        <SelectValue placeholder="Все статусы" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">Все статусы</SelectItem>
                        <SelectItem value="active">Активна</SelectItem>
                        <SelectItem value="inactive">Неактивна</SelectItem>
                    </SelectContent>
                </Select>
            </FilterField>
        </DocumentHeader>
    );
};