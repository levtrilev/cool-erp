// frontend/src/modules/sales/goods/GoodsHeader.tsx
import { Input } from "@/components/ui/input";
import { Search, User, FolderOpen, Package, Layers, ListFilter } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { ReferenceSelect, type ReferenceItem } from "@/lib/reusable/ReferenceSelect";
import { readUsersUsersGet } from "@/api/generated/users/users";
import { getSectionsSectionsGet } from "@/api/generated/sections/sections";
import { getSalesItemTypesSalesItemTypesGet } from "@/api/generated/sales-item-types/sales-item-types";
import { MobileCalendarDialog } from "@/lib/reusable/MobileCalendarDialog";
import { DesktopCalendarPopover } from "@/lib/reusable/DesktopCalendarPopover";
import { DocumentHeader } from "@/lib/reusable/DocumentHeader";
import { FilterField } from "@/lib/reusable/FilterField";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

/** ✅ Статусы документа (совпадают с NoteUpdateSchemaDocStatus) */
const DOC_STATUS_OPTIONS = [
    { value: "draft", label: "Черновик" },
    { value: "pending", label: "На утверждении" },
    { value: "approved", label: "Утверждён" },
    { value: "active", label: "Действует" },
    { value: "archived", label: "Архив" },
];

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

    // ✅ Фильтры шапки (как в Заметках)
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
    searchInput, onSearchInputChange, total, isLoading, onRefresh, onCreate,
    activeFiltersCount = 0, onResetFilters, onResetWidths,
    itemTypeIdFilter, onItemTypeIdFilterChange,
    authorIdFilter, onAuthorIdFilterChange,
    sectionIdFilter, onSectionIdFilterChange,
    statusFilter, onStatusFilterChange,
    dateRange, onDateRangeChange,
    isMobile, filtersOpen, onToggleFilters,
}: GoodsHeaderProps) => {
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
                    placeholder="Поиск по названию, описанию, номеру..."
                    className="border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm text-muted-foreground w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors outline-none"
                />
            </FilterField>

            {/* ✅ Тип номенклатуры */}
            <FilterField
                icon={Layers}
                hasValue={!!itemTypeIdFilter}
                onClear={() => onItemTypeIdFilterChange(undefined)}
                widthClass="lg:w-[280px]"
            >
                <ReferenceSelect
                    fetchFn={async (params) => {
                        const response = await getSalesItemTypesSalesItemTypesGet({
                            skip: params.skip,
                            limit: params.limit,
                            search: params.search,
                        });
                        const items: ReferenceItem[] = (response?.data?.items ?? []).map(
                            (t: any) => ({ id: t.id, name: t.name }),
                        );
                        return { items, total: response?.data?.total ?? 0 };
                    }}
                    queryKey={["sales-item-types-for-goods-filter"]}
                    value={itemTypeIdFilter || ""}
                    onValueChange={(value) => onItemTypeIdFilterChange(value || undefined)}
                    placeholder="Все типы"
                    heading="Выберите тип номенклатуры"
                    triggerClassName="border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors"
                />
            </FilterField>

            {/* ✅ Автор */}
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
                    queryKey={["users-for-goods-filter"]}
                    value={authorIdFilter || ""}
                    onValueChange={(value) => onAuthorIdFilterChange(value || undefined)}
                    placeholder="Все авторы"
                    heading="Выберите автора"
                    columns={[{ column: "description", label: "Имя" }]}
                    triggerClassName="border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors"
                />
            </FilterField>

            {/* ✅ Раздел */}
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
                    queryKey={["sections-for-goods-filter"]}
                    value={sectionIdFilter || ""}
                    onValueChange={(value) => onSectionIdFilterChange(value || undefined)}
                    placeholder="Все разделы"
                    heading="Выберите раздел"
                    triggerClassName="border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors"
                />
            </FilterField>

            {/* ✅ Статус */}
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

            {/* ✅ Дата обновления */}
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
                        // ← ДОБАВЛЕН truncate w-full, чтобы текст не вылезал
                        triggerClassName="h-9 px-0 bg-transparent hover:bg-transparent text-sm flex items-center group-hover:text-foreground group-focus-within:text-foreground transition-colors truncate w-full"
                    />
                )}
            </FilterField>
        </DocumentHeader>
    );
};