// frontend/src/modules/sales/orders/OrdersHeader.tsx
import { Input } from "@/components/ui/input";
import { Search, User, Contact, ShoppingCart, Truck, ListFilter } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { DocumentHeader } from "@/lib/reusable/DocumentHeader";
import { FilterField } from "@/lib/reusable/FilterField";
import { ReferenceSelect } from "@/lib/reusable/ReferenceSelect";
import { MobileCalendarDialog } from "@/lib/reusable/MobileCalendarDialog";
import { DesktopCalendarPopover } from "@/lib/reusable/DesktopCalendarPopover";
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

    customerIdFilter?: string;
    onCustomerIdFilterChange: (value: string | undefined) => void;
    supplierIdFilter?: string;
    onSupplierIdFilterChange: (value: string | undefined) => void;
    managerIdFilter?: string;
    onManagerIdFilterChange: (value: string | undefined) => void;

    // ✅ Новые фильтры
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
    customerIdFilter, onCustomerIdFilterChange,
    supplierIdFilter, onSupplierIdFilterChange,
    managerIdFilter, onManagerIdFilterChange,
    statusFilter, onStatusFilterChange,
    dateRange, onDateRangeChange,
    deliveryDateRange, onDeliveryDateRangeChange,
    isMobile, filtersOpen, onToggleFilters,
}: OrdersHeaderProps) => {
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

            {/* ✅ Статус */}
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
                    fetchFn={async (params) => {
                        const res = await listCompaniesBusinessPartnersCompaniesGet({ skip: params.skip, limit: params.limit, search: params.search });
                        // ✅ без as any — BpCompanyResponseSchema
                        return {
                            items: (res?.data?.items ?? []).map((c: BpCompanyResponseSchema) => ({ id: c.id, name: c.name })),
                            total: res?.data?.total ?? 0,
                        };
                    }}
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
                    fetchFn={async (params) => {
                        const res = await listCompaniesBusinessPartnersCompaniesGet({ skip: params.skip, limit: params.limit, search: params.search });
                        // ✅ без as any — BpCompanyResponseSchema
                        return {
                            items: (res?.data?.items ?? []).map((c: BpCompanyResponseSchema) => ({ id: c.id, name: c.name })),
                            total: res?.data?.total ?? 0,
                        };
                    }}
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
                    fetchFn={async (params) => {
                        const res = await readUsersUsersGet({ skip: params.skip, limit: params.limit, search: params.search });
                        // ✅ без as any — UserResponseSchema
                        return {
                            items: (res?.data?.items ?? []).map((u: UserResponseSchema) => ({ id: u.id, name: u.name })),
                            total: res?.data?.total ?? 0,
                        };
                    }}
                    queryKey={["users-for-order-filter"]}
                    value={managerIdFilter || ""}
                    onValueChange={(v) => onManagerIdFilterChange(v || undefined)}
                    placeholder="Все менеджеры"
                    heading="Менеджеры"
                    triggerClassName={FILTER_REFERENCE_TRIGGER_CLASS}
                />
            </FilterField>

            {/* ✅ Дата документа */}
            <FilterField hasValue={!!dateRange?.from} onClear={() => onDateRangeChange(undefined)} widthClass="lg:w-[240px]">
                {isMobile ? (
                    <MobileCalendarDialog dateRange={dateRange} onSelect={onDateRangeChange} placeholder="Дата док..." />
                ) : (
                    <DesktopCalendarPopover dateRange={dateRange} onSelect={onDateRangeChange} placeholder="Дата док..." triggerClassName="h-9 px-0 bg-transparent text-sm w-full" />
                )}
            </FilterField>

            {/* ✅ Дата исполнения */}
            <FilterField hasValue={!!deliveryDateRange?.from} onClear={() => onDeliveryDateRangeChange(undefined)} widthClass="lg:w-[240px]">
                {isMobile ? (
                    <MobileCalendarDialog dateRange={deliveryDateRange} onSelect={onDeliveryDateRangeChange} placeholder="Дата исп..." />
                ) : (
                    <DesktopCalendarPopover dateRange={deliveryDateRange} onSelect={onDeliveryDateRangeChange} placeholder="Дата исп..." triggerClassName="h-9 px-0 bg-transparent text-sm w-full" />
                )}
            </FilterField>
        </DocumentHeader>
    );
};