// frontend/src/modules/sales/orders/OrdersHeader.tsx
import { useCallback } from "react";
import { Input } from "@/components/ui/input";
import { Search, User, Contact, ShoppingCart, Truck, ListFilter } from "lucide-react";
import type { DateRange } from "@/lib/reusable/DateRange";
import { DocumentHeader } from "@/lib/reusable/DocumentTable/DocumentHeader";
import { FilterField } from "@/lib/reusable/DocumentTable/FilterField";
import { ReferenceSelect } from "@/lib/reusable/ReferenceSelect";
import { PeriodDatePicker } from "@/lib/reusable/PeriodDatePicker";
import { readUsersUsersGet } from "@/api/generated/users/users";
import { listCompaniesBusinessPartnersCompaniesGet } from "@/api/generated/business-partners-companies/business-partners-companies";
import type {
    BpCompanyResponseSchema,
    UserResponseSchema,
} from "@/api/generated/coolERP.schemas";
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { DOC_STATUS_LABELS } from "./schemas";
import { SORT_FILTER_COLUMNS, type ColumnId } from "./orders.constants";

// ✅ Не дублируем локально — производим от DOC_STATUS_LABELS (гайд п.9)
const DOC_STATUS_OPTIONS = Object.entries(DOC_STATUS_LABELS).map(
    ([value, label]) => ({ value, label }),
);

// ✅ Эталон классов для Input внутри FilterField (гайд п.4)
const FILTER_INPUT_CLASS =
    "border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm text-muted-foreground w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors outline-none";

// ✅ Эталон классов для SelectTrigger внутри FilterField (гайд п.4)
const FILTER_SELECT_TRIGGER_CLASS =
    "border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm w-full text-muted-foreground hover:text-foreground group-hover:text-foreground group-focus-within:text-foreground transition-colors [&>span]:truncate";

// ✅ Эталон классов для ReferenceSelect.triggerClassName (гайд п.4)
const FILTER_REFERENCE_TRIGGER_CLASS =
    "border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors";

interface OrdersHeaderProps {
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

    customerIdFilter?: string;
    onCustomerIdFilterChange: (value: string | undefined) => void;
    supplierIdFilter?: string;
    onSupplierIdFilterChange: (value: string | undefined) => void;
    managerIdFilter?: string;
    onManagerIdFilterChange: (value: string | undefined) => void;

    statusFilter?: string;
    onStatusFilterChange: (value: string | undefined) => void;
    dateRange?: DateRange;
    onDateRangeChange: (range: DateRange | undefined) => void;
    deliveryDateRange?: DateRange;
    onDeliveryDateRangeChange: (range: DateRange | undefined) => void;

    isMobile: boolean;
    filtersOpen: boolean;
    onToggleFilters: () => void;
}

export const OrdersHeader = ({
    searchInput, onSearchInputChange, total, isLoading, onRefresh, onCreate,
    activeFiltersCount = 0, onResetFilters, onResetWidths,
    sortColumnId,
    sortDirection,
    customerIdFilter, onCustomerIdFilterChange,
    supplierIdFilter, onSupplierIdFilterChange,
    managerIdFilter, onManagerIdFilterChange,
    statusFilter, onStatusFilterChange,
    dateRange, onDateRangeChange,
    deliveryDateRange, onDeliveryDateRangeChange,
    isMobile, filtersOpen, onToggleFilters,
}: OrdersHeaderProps) => {
    // ✅ Стабильные ссылки fetchFn (гайд п.4, v2.6)
    const fetchCustomerCompanies = useCallback(async (params: { skip: number; limit: number; search?: string }) => {
        const res = await listCompaniesBusinessPartnersCompaniesGet({ skip: params.skip, limit: params.limit, search: params.search });
        return {
            items: (res?.data?.items ?? []).map((c: BpCompanyResponseSchema) => ({ id: c.id, name: c.name })),
            total: res?.data?.total ?? 0,
        };
    }, []);

    const fetchSupplierCompanies = useCallback(async (params: { skip: number; limit: number; search?: string }) => {
        const res = await listCompaniesBusinessPartnersCompaniesGet({ skip: params.skip, limit: params.limit, search: params.search });
        return {
            items: (res?.data?.items ?? []).map((c: BpCompanyResponseSchema) => ({ id: c.id, name: c.name })),
            total: res?.data?.total ?? 0,
        };
    }, []);

    const fetchManagers = useCallback(async (params: { skip: number; limit: number; search?: string }) => {
        const res = await readUsersUsersGet({ skip: params.skip, limit: params.limit, search: params.search });
        return {
            items: (res?.data?.items ?? []).map((u: UserResponseSchema) => ({ id: u.id, name: u.name })),
            total: res?.data?.total ?? 0,
        };
    }, []);
    const sortLabel = sortColumnId
        ? SORT_FILTER_COLUMNS.find((c) => c.id === sortColumnId)?.label
        : undefined;
    return (
        <DocumentHeader
            icon={ShoppingCart}
            title="Заказы продаж"
            total={total}
            isLoading={isLoading}
            onRefresh={onRefresh}
            onCreate={onCreate}
            createLabel="Создать заказ"
            activeFiltersCount={activeFiltersCount}
            onResetFilters={onResetFilters}
            onResetWidths={onResetWidths}
            sortLabel={sortLabel}
            sortDirection={sortDirection ?? undefined}
            isMobile={isMobile}
            filtersOpen={filtersOpen}
            onToggleFilters={onToggleFilters}
        >
            <FilterField icon={Search} hasValue={!!searchInput} onClear={() => onSearchInputChange("")}>
                <Input
                    value={searchInput}
                    onChange={(e) => onSearchInputChange(e.target.value)}
                    placeholder="Поиск по номеру..."
                    className={FILTER_INPUT_CLASS}
                />
            </FilterField>

            <FilterField
                icon={ListFilter}
                hasValue={!!statusFilter}
                onClear={() => onStatusFilterChange(undefined)}
                widthClass="lg:w-[220px]"
            >
                <Select value={statusFilter || "all"} onValueChange={(val) => onStatusFilterChange(val === "all" ? undefined : val)}>
                    <SelectTrigger className={FILTER_SELECT_TRIGGER_CLASS}>
                        <SelectValue placeholder="Все статусы" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">Все статусы</SelectItem>
                        {DOC_STATUS_OPTIONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </FilterField>

            <FilterField icon={Contact} hasValue={!!customerIdFilter} onClear={() => onCustomerIdFilterChange(undefined)} widthClass="lg:w-[220px]">
                <ReferenceSelect
                    fetchFn={fetchCustomerCompanies}
                    queryKey={["companies-for-order-filter"]}
                    value={customerIdFilter || ""}
                    onValueChange={(v) => onCustomerIdFilterChange(v || undefined)}
                    placeholder="Все заказчики"
                    heading="Заказчики"
                    triggerClassName={FILTER_REFERENCE_TRIGGER_CLASS}
                />
            </FilterField>

            <FilterField icon={Truck} hasValue={!!supplierIdFilter} onClear={() => onSupplierIdFilterChange(undefined)} widthClass="lg:w-[220px]">
                <ReferenceSelect
                    fetchFn={fetchSupplierCompanies}
                    queryKey={["suppliers-for-order-filter"]}
                    value={supplierIdFilter || ""}
                    onValueChange={(v) => onSupplierIdFilterChange(v || undefined)}
                    placeholder="Все поставщики"
                    heading="Поставщики"
                    triggerClassName={FILTER_REFERENCE_TRIGGER_CLASS}
                />
            </FilterField>

            <FilterField icon={User} hasValue={!!managerIdFilter} onClear={() => onManagerIdFilterChange(undefined)} widthClass="lg:w-[220px]">
                <ReferenceSelect
                    fetchFn={fetchManagers}
                    queryKey={["users-for-order-filter"]}
                    value={managerIdFilter || ""}
                    onValueChange={(v) => onManagerIdFilterChange(v || undefined)}
                    placeholder="Все менеджеры"
                    heading="Менеджеры"
                    triggerClassName={FILTER_REFERENCE_TRIGGER_CLASS}
                />
            </FilterField>

            <FilterField
                hasValue={!!dateRange?.from}
                onClear={() => onDateRangeChange(undefined)}
                widthClass="lg:w-[240px]"
            >
                <PeriodDatePicker
                    dateRange={dateRange}
                    onSelect={onDateRangeChange}
                    placeholder="Дата документа..."
                    triggerClassName="h-9 px-0 bg-transparent hover:bg-transparent text-sm flex items-center group-hover:text-foreground group-focus-within:text-foreground transition-colors"
                />
            </FilterField>

            {/* ✅ Фильтр «Дата исполнения» — добавлен (функциональный баг: был в props, но не рендерился) */}
            <FilterField
                hasValue={!!deliveryDateRange?.from}
                onClear={() => onDeliveryDateRangeChange(undefined)}
                widthClass="lg:w-[240px]"
            >
                <PeriodDatePicker
                    dateRange={deliveryDateRange}
                    onSelect={onDeliveryDateRangeChange}
                    placeholder="Дата исполнения..."
                    triggerClassName="h-9 px-0 bg-transparent hover:bg-transparent text-sm flex items-center group-hover:text-foreground group-focus-within:text-foreground transition-colors"
                />
            </FilterField>
        </DocumentHeader>
    );
};