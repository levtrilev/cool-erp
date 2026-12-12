// frontend/src/core/notes/NotesHeader.tsx
import { Input } from "@/components/ui/input";
import { Search, FileText, User, ListFilter, FolderOpen } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { ReferenceSelect, type ReferenceItem } from "@/lib/reusable/ReferenceSelect";
import { readUsersUsersGet } from "@/api/generated/users/users";
import { getSectionsSectionsGet } from "@/api/generated/sections/sections";
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from "@/components/ui/select";
import { MobileCalendarDialog } from "@/lib/reusable/MobileCalendarDialog";
import { DesktopCalendarPopover } from "@/lib/reusable/DesktopCalendarPopover";
import { DOC_STATUS_LABELS } from "./schemas";
import { DocumentHeader } from "@/lib/reusable/DocumentHeader";
import { FilterField } from "@/lib/reusable/FilterField";

interface NotesHeaderProps {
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
    statusFilter?: string;
    onStatusFilterChange: (value: string | undefined) => void;
    dateRange?: DateRange;
    onDateRangeChange: (range: DateRange | undefined) => void;
    isMobile: boolean;
    filtersOpen: boolean;
    onToggleFilters: () => void;
}

export const NotesHeader = ({
    searchInput,
    onSearchInputChange,
    total,
    isLoading,
    onRefresh,
    onCreate,
    activeFiltersCount = 0,
    onResetFilters,
    onResetWidths,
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
}: NotesHeaderProps) => {
    return (
        <DocumentHeader
            icon={FileText}
            title="Заметки"
            total={total}
            isLoading={isLoading}
            onRefresh={onRefresh}
            onCreate={onCreate}
            createLabel="Создать заметку"
            activeFiltersCount={activeFiltersCount}
            onResetFilters={onResetFilters}
            onResetWidths={onResetWidths}
            isMobile={isMobile}
            filtersOpen={filtersOpen}
            onToggleFilters={onToggleFilters}
        >
            {/* ✅ Поиск */}
            <FilterField
                icon={Search}
                hasValue={!!searchInput}
                onClear={() => onSearchInputChange("")}
            >
                <Input
                    value={searchInput}
                    onChange={(e) => onSearchInputChange(e.target.value)}
                    placeholder="Поиск по названию и содержимому..."
                    // ✅ Добавили group-hover:text-foreground и group-focus-within:text-foreground
                    className="border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm text-muted-foreground w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors outline-none"
                />
            </FilterField>

            {/* ✅ Автор */}
            <FilterField
                icon={User}
                hasValue={!!authorIdFilter}
                onClear={() => onAuthorIdFilterChange(undefined)}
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
                    queryKey={["users-for-notes-filter"]}
                    value={authorIdFilter || ""}
                    onValueChange={(value) => onAuthorIdFilterChange(value || undefined)}
                    placeholder="Все авторы"
                    heading="Выберите автора"
                    columns={[{ column: "description", label: "Имя" }]}
                    // ✅ Добавили group-hover:text-foreground и group-focus-within:text-foreground
                    triggerClassName="border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors"
                />
            </FilterField>

            {/* ✅ Раздел */}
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
                            (s: any) => ({ id: s.id, name: s.name }),
                        );
                        return { items, total: response?.data?.total ?? 0 };
                    }}
                    queryKey={["sections-for-notes-filter"]}
                    value={sectionIdFilter || ""}
                    onValueChange={(value) => onSectionIdFilterChange(value || undefined)}
                    placeholder="Все разделы"
                    heading="Выберите раздел"
                    // ✅ Добавили group-hover:text-foreground и group-focus-within:text-foreground
                    triggerClassName="border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors"
                />
            </FilterField>

            {/* ✅ Статус (свой размер lg:w-[220px]) */}
            <FilterField
                icon={ListFilter}
                hasValue={!!statusFilter}
                onClear={() => onStatusFilterChange(undefined)}
                widthClass="lg:w-[220px]"
            >
                <Select
                    value={statusFilter || "all"}
                    onValueChange={(val) => onStatusFilterChange(val === "all" ? undefined : val)}
                >
                    <SelectTrigger className="border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm w-full text-muted-foreground hover:text-foreground group-hover:text-foreground group-focus-within:text-foreground transition-colors [&>span]:truncate">
                        <SelectValue placeholder="Все статусы" />
                    </SelectTrigger>

                    {/* ✅ Убрали жесткую привязку ширины, чтобы список не выезжал */}
                    <SelectContent>
                        <SelectItem value="all">Все статусы</SelectItem>
                        {Object.entries(DOC_STATUS_LABELS).map(([value, label]) => (
                            <SelectItem key={value} value={value}>
                                {label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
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