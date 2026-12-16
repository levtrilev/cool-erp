// frontend/src/core/audit/AuditAccessTab.tsx
import { useState, useRef, useMemo } from "react";
import { format } from "date-fns";
import type { DateRange } from "react-day-picker";
import { useMediaQuery } from "@/components/hooks/useMediaQuery";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { DesktopCalendarPopover } from "@/lib/reusable/DesktopCalendarPopover";
import { MobileCalendarDialog } from "@/lib/reusable/MobileCalendarDialog";
import {
    ReferenceSelect,
    type ReferenceItem,
} from "@/lib/reusable/ReferenceSelect";
import { readUsersUsersGet } from "@/api/generated/users/users";
import { useListAccessAudit } from "@/api/generated/audit-access-logs/audit-access-logs";
import { User, X, Settings2, ListFilter, Filter, ChevronDown } from "lucide-react";
import { Pagination } from "@/lib/reusable/Pagination";
import { AuditHeader } from "./AuditHeader";
import { AXIOS_INSTANCE } from "@/api/custom-instance";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { FilterField } from "@/lib/reusable/FilterField";
import { AuditAccessTable } from "./components/AuditAccessTable";
import { AuditAccessCards } from "./components/AuditAccessCards";
import type { AuditAccessItem, AuditAccessQueryFilters } from "./schemas";
import {
    ACCESS_ACTION_OPTIONS,
    ACCESS_STATUS_OPTIONS,
} from "./audit.constants";

// ✅ Эталон классов для SelectTrigger внутри FilterField (гайд п.4)
const FILTER_SELECT_TRIGGER_CLASS =
    "border-0 shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=open]:ring-0 data-[state=open]:ring-offset-0 data-[state=open]:border-transparent data-[state=open]:bg-transparent h-auto p-0 bg-transparent text-sm w-full text-muted-foreground hover:text-foreground group-hover:text-foreground group-focus-within:text-foreground transition-colors [&>span]:truncate";

// ✅ Эталон классов для ReferenceSelect.triggerClassName (гайд п.4)
const FILTER_REFERENCE_TRIGGER_CLASS =
    "border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full group-hover:text-foreground group-focus-within:text-foreground transition-colors";

interface AuditAccessTabProps {
    activeTab: "access" | "data";
    onTabChange: (value: "access" | "data") => void;
}

export const AuditAccessTab = ({
    activeTab,
    onTabChange,
}: AuditAccessTabProps) => {
    const { toast } = useToast();

    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [jumpInput, setJumpInput] = useState("");

    const [userEmailFilter, setUserEmailFilter] = useState<string | undefined>(
        undefined,
    );
    const [actionFilter, setActionFilter] = useState<string | undefined>(
        undefined,
    );
    const [statusFilter, setStatusFilter] = useState<string | undefined>(
        undefined,
    );
    const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);

    const isMobile = useMediaQuery("(max-width: 1023px)");
    const [filtersOpen, setFiltersOpen] = useState(false);

    const activeFiltersCount = [
        userEmailFilter,
        actionFilter,
        statusFilter,
        dateRange?.from,
    ].filter(Boolean).length;

    const startDate = dateRange?.from
        ? format(dateRange.from, "yyyy-MM-dd")
        : undefined;
    const endDate = dateRange?.to
        ? format(dateRange.to, "yyyy-MM-dd")
        : undefined;
    const skip = (page - 1) * pageSize;

    const [isExporting, setIsExporting] = useState(false);
    const exportRef = useRef(false);

    const queryFilters: AuditAccessQueryFilters = useMemo(
        () => ({
            skip,
            limit: pageSize,
            user_email: userEmailFilter,
            action: actionFilter,
            status: statusFilter,
            start_date: startDate,
            end_date: endDate,
        }),
        [
            skip,
            pageSize,
            userEmailFilter,
            actionFilter,
            statusFilter,
            startDate,
            endDate,
        ],
    );

    const { data, isLoading, isFetching, refetch } = useListAccessAudit(
        queryFilters,
        { query: { refetchOnMount: "always" } },
    );

    const total: number = data?.data?.total ?? 0;
    const items: AuditAccessItem[] = (data?.data?.items ?? []) as AuditAccessItem[];

    const handleExport = async () => {
        const params = new URLSearchParams();
        if (userEmailFilter) params.append("user_email", userEmailFilter);
        if (actionFilter) params.append("action", actionFilter);
        if (statusFilter) params.append("status", statusFilter);
        if (startDate) params.append("start_date", startDate);
        if (endDate) params.append("end_date", endDate);

        if (exportRef.current) return;
        exportRef.current = true;
        setIsExporting(true);

        try {
            const url = `/api/v1/audit/export/access?${params.toString()}`;
            const response = await AXIOS_INSTANCE.get(url, { responseType: "blob" });
            const blob = new Blob([response.data], { type: "text/csv;charset=utf-8;" });
            const downloadUrl = window.URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = downloadUrl;
            a.download = `access_audit_${new Date().toISOString().slice(0, 10)}.csv`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(downloadUrl);
        } catch (error) {
            console.error("Ошибка экспорта:", error);
            toast({
                variant: "destructive",
                title: "Ошибка",
                description: "Не удалось скачать файл",
            });
        } finally {
            exportRef.current = false;
            setIsExporting(false);
        }
    };

    const resetAllFilters = () => {
        setUserEmailFilter(undefined);
        setActionFilter(undefined);
        setStatusFilter(undefined);
        setDateRange(undefined);
        setPage(1);
    };

    return (
        <div className="flex flex-col h-full gap-4">
            <div className="shrink-0">
                <AuditHeader
                    activeTab={activeTab}
                    onTabChange={onTabChange}
                    total={total}
                    isFetching={isFetching}
                    onRefresh={refetch}
                    onExport={handleExport}
                    isExporting={isExporting}
                    activeFiltersCount={activeFiltersCount}
                    onResetFilters={resetAllFilters}
                />
            </div>

            <div className="lg:hidden shrink-0">
                <Button
                    variant="outline"
                    className="w-full justify-between h-10"
                    onClick={() => setFiltersOpen((v) => !v)}
                >
                    <span className="flex items-center gap-2">
                        <Filter className="h-4 w-4" />
                        Фильтры
                        {activeFiltersCount > 0 && (
                            <span className="bg-primary text-primary-foreground text-[10px] rounded-full px-1.5 py-0.5 leading-none">
                                {activeFiltersCount}
                            </span>
                        )}
                    </span>
                    <ChevronDown
                        className={`h-4 w-4 transition-transform ${filtersOpen ? "rotate-180" : ""}`}
                    />
                </Button>
            </div>

            <div
                className={`bg-muted/40 border rounded-lg p-3 shadow-sm shrink-0 grid grid-cols-2 gap-2 lg:flex lg:flex-wrap lg:gap-3 lg:items-center ${filtersOpen ? "grid" : "hidden"} lg:flex`}
            >
                {/* Пользователь */}
                <div className="col-span-2 lg:col-span-1 flex items-center gap-2 border rounded-md px-3 h-9 bg-background w-full lg:w-[320px] shrink-0">
                    <User className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0">
                        <ReferenceSelect
                            fetchFn={async (params) => {
                                const response = await readUsersUsersGet({
                                    skip: params.skip,
                                    limit: params.limit,
                                    search: params.search,
                                });
                                const items: ReferenceItem[] = (
                                    response?.data?.items ?? []
                                ).map((u) => ({
                                    id: u.email,
                                    name: u.email,
                                    description: u.name,
                                }));
                                return { items, total: response?.data?.total ?? 0 };
                            }}
                            queryKey={["users-for-audit-filter"]}
                            value={userEmailFilter || ""}
                            onValueChange={(value) => {
                                setUserEmailFilter(value || undefined);
                                setPage(1);
                            }}
                            placeholder="Все пользователи"
                            selectedLabel={undefined}
                            heading="Выберите пользователя"
                            columns={[{ column: "description", label: "Имя" }]}
                            triggerClassName={FILTER_REFERENCE_TRIGGER_CLASS}
                        />
                    </div>
                    {userEmailFilter && (
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground"
                            onClick={() => {
                                setUserEmailFilter(undefined);
                                setPage(1);
                            }}
                        >
                            <X className="h-3 w-3" />
                        </Button>
                    )}
                </div>

                {/* Действие */}
                <FilterField
                    icon={Settings2}
                    hasValue={!!actionFilter}
                    onClear={() => {
                        setActionFilter(undefined);
                        setPage(1);
                    }}
                    widthClass="lg:w-[220px]"
                >
                    <Select
                        value={actionFilter || "all"}
                        onValueChange={(val) => {
                            setActionFilter(val === "all" ? undefined : val);
                            setPage(1);
                        }}
                    >
                        <SelectTrigger className={FILTER_SELECT_TRIGGER_CLASS}>
                            <SelectValue placeholder="Все действия" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Все действия</SelectItem>
                            {ACCESS_ACTION_OPTIONS.map((opt) => (
                                <SelectItem key={opt.value} value={opt.value}>
                                    {opt.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </FilterField>

                {/* Статус */}
                <FilterField
                    icon={ListFilter}
                    hasValue={!!statusFilter}
                    onClear={() => {
                        setStatusFilter(undefined);
                        setPage(1);
                    }}
                    widthClass="lg:w-[220px]"
                >
                    <Select
                        value={statusFilter || "all"}
                        onValueChange={(val) => {
                            setStatusFilter(val === "all" ? undefined : val);
                            setPage(1);
                        }}
                    >
                        <SelectTrigger className={FILTER_SELECT_TRIGGER_CLASS}>
                            <SelectValue placeholder="Все статусы" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Все статусы</SelectItem>
                            {ACCESS_STATUS_OPTIONS.map((opt) => (
                                <SelectItem key={opt.value} value={opt.value}>
                                    {opt.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </FilterField>

                {/* Период */}
                <FilterField
                    hasValue={!!dateRange?.from}
                    onClear={() => {
                        setDateRange(undefined);
                        setPage(1);
                    }}
                    widthClass="col-span-2 lg:w-[240px]"
                >
                    {isMobile ? (
                        <MobileCalendarDialog
                            dateRange={dateRange}
                            onSelect={(range) => {
                                setDateRange(range);
                                setPage(1);
                            }}
                            placeholder="Выберите период"
                        />
                    ) : (
                        <DesktopCalendarPopover
                            dateRange={dateRange}
                            onSelect={(range) => {
                                setDateRange(range);
                                setPage(1);
                            }}
                            placeholder="Выберите период"
                            triggerClassName="h-9 px-0 bg-transparent text-sm w-full"
                        />
                    )}
                </FilterField>

                <div className="col-span-2 lg:hidden mt-2">
                    {activeFiltersCount > 0 && (
                        <Button
                            variant="outline"
                            className="w-full h-10"
                            onClick={resetAllFilters}
                        >
                            <X className="h-4 w-4 mr-2" /> Сбросить все фильтры
                        </Button>
                    )}
                </div>
            </div>

            <div className="flex-1 min-h-0">
                {isLoading ? (
                    <div className="space-y-3 p-2">
                        {[1, 2, 3, 4, 5].map((i) => (
                            <div
                                key={i}
                                className="flex items-center gap-4 p-3 border rounded-lg bg-card"
                            >
                                <div className="h-4 w-32 bg-muted animate-pulse rounded" />
                                <div className="h-4 w-24 bg-muted animate-pulse rounded" />
                                <div className="h-4 flex-1 bg-muted animate-pulse rounded" />
                                <div className="h-4 w-16 bg-muted animate-pulse rounded" />
                            </div>
                        ))}
                    </div>
                ) : items.length ? (
                    <>
                        <div className="hidden lg:block w-full">
                            <AuditAccessTable
                                items={items}
                                isFetching={isFetching}
                                isLoading={isLoading}
                            />
                        </div>
                        <div className="block lg:hidden">
                            <AuditAccessCards
                                items={items}
                                isFetching={isFetching}
                                isLoading={isLoading}
                            />
                        </div>
                    </>
                ) : (
                    <div className="flex flex-col items-center justify-center text-muted-foreground py-12 text-center px-4">
                        <ListFilter className="h-12 w-12 mb-4 opacity-20" />
                        {activeFiltersCount > 0 ? (
                            <>
                                <p className="text-lg font-medium">
                                    По вашему запросу ничего не найдено
                                </p>
                                <p className="text-sm mb-4">
                                    Попробуйте изменить параметры фильтра или периода
                                </p>
                                <Button variant="outline" onClick={resetAllFilters}>
                                    <X className="h-4 w-4 mr-2" /> Сбросить фильтры
                                </Button>
                            </>
                        ) : (
                            <>
                                <p className="text-lg font-medium">Записей пока нет</p>
                                <p className="text-sm">
                                    Как только появятся события, они отобразятся здесь
                                </p>
                            </>
                        )}
                    </div>
                )}
            </div>

            <div className="shrink-0">
                <Pagination
                    page={page}
                    pageSize={pageSize}
                    total={total}
                    isFetching={isFetching}
                    jumpInput={jumpInput}
                    onPageChange={setPage}
                    onPageSizeChange={(val) => {
                        setPageSize(Number(val));
                        setPage(1);
                    }}
                    onJumpInputChange={setJumpInput}
                />
            </div>
        </div>
    );
};
