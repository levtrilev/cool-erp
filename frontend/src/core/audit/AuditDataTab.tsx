import { useState, useRef } from "react";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import type { DateRange } from "react-day-picker";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ReferenceSelect, type ReferenceItem } from "@/lib/reusable/ReferenceSelect";
import { readUsersUsersGet } from "@/api/generated/users/users";
import { useListDataAudit } from "@/api/generated/audit-access-logs/audit-access-logs";
import { User, X, CalendarIcon, FileText, Settings2, Search, Plus, Pencil, Trash2 } from "lucide-react";
import { AuditPagination } from "./AuditPagination";
import { AuditChangesCell } from "./AuditChangesCell";
import { AuditHeader } from "./AuditHeader";
import { useToast } from "@/components/ui/use-toast";
import { AXIOS_INSTANCE } from "@/api/custom-instance";
import React from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const isUUID = (str: string): boolean => {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
};

const getEntityTypeName = (entityType: string): string => {
    const entityNames: Record<string, string> = {
        note: "Заметки",
        section: "Разделы",
        user: "Пользователи",
        role: "Роли",
        goods: "Товары",
        warehouse: "Склады",
        tenant: "Организации",
        doctype: "Типы документов",
        company: "Компании",
        region: "Регионы",
        sales_order: "Заказы продаж",
        sales_item_type: "Типы номенклатуры",
        domain: "Домены",
    };
    return entityNames[entityType] || entityType;
};

interface AuditDataTabProps {
    activeTab: "access" | "data";
    onTabChange: (value: "access" | "data") => void;
}

export const AuditDataTab = ({ activeTab, onTabChange }: AuditDataTabProps) => {
    const { toast } = useToast();
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [jumpInput, setJumpInput] = useState("");

    const [isExporting, setIsExporting] = useState(false);
    const exportRef = useRef(false); // ✅ Мгновенный флаг

    const [entityTypeFilter, setEntityTypeFilter] = useState<string | undefined>(undefined);
    const [actionFilter, setActionFilter] = useState<string | undefined>(undefined);
    const [userEmailFilter, setUserEmailFilter] = useState<string | undefined>(undefined);
    const [entityIdFilter, setEntityIdFilter] = useState<string | undefined>(undefined);
    const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);

    const entityTypeOptions = [
        { value: undefined, label: "Все типы" },
        { value: "note", label: "Заметки" },
        { value: "warehouse", label: "Склады" },
        { value: "company", label: "Компании" },
        { value: "region", label: "Регионы" },
        { value: "sales_order", label: "Заказы" },
        { value: "goods", label: "Товары" },
        { value: "sales_item_type", label: "Типы номенклатуры" },
        { value: "user", label: "Пользователи" },
        { value: "section", label: "Разделы" },
        { value: "domain", label: "Домены" },
        { value: "doctype", label: "Типы документов" },
        { value: "role", label: "Роли" },
    ];

    const actionOptions = [
        { value: "", label: "Все действия" },
        { value: "create", label: "Создание" },
        { value: "update", label: "Обновление" },
        { value: "delete", label: "Удаление" },
    ];

    const startDate = dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : undefined;
    const endDate = dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : undefined;
    const skip = (page - 1) * pageSize;

    const isEntityIdUuid = entityIdFilter ? isUUID(entityIdFilter) : false;

    const { data, isLoading, isFetching, refetch } = useListDataAudit(
        {
            skip,
            limit: pageSize,
            entity_type: entityTypeFilter,
            action: actionFilter,
            user_email: userEmailFilter,
            start_date: startDate,
            end_date: endDate,
            entity_id: isEntityIdUuid ? entityIdFilter : undefined,
            entity_name: !isEntityIdUuid && entityIdFilter ? entityIdFilter : undefined,
        } as any,
        { query: { refetchOnMount: "always" } },
    );

    const total = (data?.data as any)?.total || 0;
    const items = data?.data?.items ?? [];

    const handleExport = async () => {
        const params = new URLSearchParams();
        if (entityTypeFilter) params.append("entity_type", entityTypeFilter);
        if (actionFilter) params.append("action", actionFilter);
        if (userEmailFilter) params.append("user_email", userEmailFilter);
        if (startDate) params.append("start_date", startDate);
        if (endDate) params.append("end_date", endDate);
        if (isEntityIdUuid) params.append("entity_id", entityIdFilter!);
        if (!isEntityIdUuid && entityIdFilter) params.append("entity_name", entityIdFilter);

        if (exportRef.current) return;
        exportRef.current = true;
        setIsExporting(true);

        try {
            // ✅ Используем настроенный инстанс (он сам подставит localhost или /)
            const url = `/api/v1/audit/export/data?${params.toString()}`;

            const response = await AXIOS_INSTANCE.get(url, {
                responseType: "blob",
            });

            // Скачиваем файл
            const blob = new Blob([response.data], { type: "text/csv;charset=utf-8;" });
            const downloadUrl = window.URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = downloadUrl;
            a.download = `data_audit_${new Date().toISOString().slice(0, 10)}.csv`;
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

    const renderActionBadge = (action: string) => {
        switch (action) {
            case "create":
                return (
                    <span className="flex items-center gap-1 text-green-600 font-medium text-sm">
                        <Plus className="h-4 w-4" /> Создание
                    </span>
                );
            case "update":
                return (
                    <span className="flex items-center gap-1 text-blue-600 font-medium text-sm">
                        <Pencil className="h-4 w-4" /> Обновление
                    </span>
                );
            case "delete":
                return (
                    <span className="flex items-center gap-1 text-red-600 font-medium text-sm">
                        <Trash2 className="h-4 w-4" /> Удаление
                    </span>
                );
            default:
                return <span className="text-sm">{action}</span>;
        }
    };

    return (
        <div className="flex flex-col h-full gap-4">
            <AuditHeader
                activeTab={activeTab}
                onTabChange={onTabChange}
                total={total}
                isFetching={isFetching}
                onRefresh={refetch}
                onExport={handleExport}
                isExporting={isExporting} // ✅ Передаём
            />

            {/* ✅ Блок фильтров (возвращён) */}
            <div className="bg-muted/40 border rounded-lg p-3 flex flex-wrap gap-3 items-center shadow-sm shrink-0">
                {/* Пользователь */}
                <div className="flex items-center gap-2 border rounded-md px-3 h-9 bg-background w-[320px] shrink-0">
                    <User className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-[180px]">
                        <ReferenceSelect
                            fetchFn={async (params) => {
                                const response = await readUsersUsersGet({ skip: params.skip, limit: params.limit, search: params.search });
                                const items: ReferenceItem[] = (response?.data?.items ?? []).map((u: any) => ({ id: u.email, name: u.email, description: u.name }));
                                return { items, total: response?.data?.total ?? 0 };
                            }}
                            queryKey={["users-for-audit-filter"]}
                            value={userEmailFilter || ""}
                            onValueChange={(value) => { setUserEmailFilter(value || undefined); setPage(1); }}
                            placeholder="Все пользователи"
                            selectedLabel={userEmailFilter || "Все пользователи"}
                            heading="Выберите пользователя"
                            columns={[{ column: "description", label: "Имя" }]}
                            triggerClassName="border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full"
                        />
                    </div>
                    {userEmailFilter && (
                        <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground" onClick={() => { setUserEmailFilter(undefined); setPage(1); }}>
                            <X className="h-3 w-3" />
                        </Button>
                    )}
                </div>

                {/* Тип сущности */}
                <div className="flex items-center gap-2 border rounded-md px-3 h-9 bg-background w-[300px] shrink-0">
                    <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0">
                        <ReferenceSelect
                            fetchFn={async (params) => {
                                const searchTerm = params.search ?? "";
                                const filtered = searchTerm
                                    ? entityTypeOptions.filter((o) => o.value !== undefined && o.label.toLowerCase().includes(searchTerm.toLowerCase()))
                                    : entityTypeOptions.filter((o) => o.value !== undefined);
                                const items: ReferenceItem[] = filtered.map((o) => ({ id: o.value as string, name: o.label }));
                                const start = params.skip;
                                const end = start + params.limit;
                                return { items: items.slice(start, end), total: items.length };
                            }}
                            queryKey={["entity-types-filter"]}
                            value={entityTypeFilter || ""}
                            onValueChange={(value) => { setEntityTypeFilter(value || undefined); setPage(1); }}
                            placeholder="Все типы"
                            selectedLabel={entityTypeFilter ? entityTypeOptions.find((o) => o.value === entityTypeFilter)?.label || "Все типы" : "Все типы"}
                            heading="Тип сущности"
                            triggerClassName="border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm w-full"
                        />
                    </div>
                    {entityTypeFilter && (
                        <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground" onClick={() => { setEntityTypeFilter(undefined); setPage(1); }}>
                            <X className="h-3 w-3" />
                        </Button>
                    )}
                </div>

                {/* Конкретный объект */}
                <div className="flex items-center gap-2 border rounded-md px-3 h-9 bg-background w-[240px] shrink-0">
                    <Search className="h-4 w-4 text-muted-foreground shrink-0" />
                    <Input
                        placeholder="ID или название объекта"
                        value={entityIdFilter || ""}
                        onChange={(e) => { setEntityIdFilter(e.target.value || undefined); setPage(1); }}
                        className="border-0 shadow-none focus-visible:ring-0 p-0 h-auto text-sm"
                    />
                    {entityIdFilter && (
                        <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground" onClick={() => { setEntityIdFilter(undefined); setPage(1); }}>
                            <X className="h-3 w-3" />
                        </Button>
                    )}
                </div>

                {/* Действие */}
                <div className="flex items-center gap-2 border rounded-md px-3 h-9 bg-background min-w-[180px] shrink-0">
                    <Settings2 className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0">
                        <Select
                            value={actionFilter || "all"}
                            onValueChange={(val) => { setActionFilter(val === "all" ? undefined : val); setPage(1); }}
                        >
                            <SelectTrigger className="border-0 shadow-none focus:ring-0 h-auto p-0 bg-transparent text-sm text-muted-foreground w-full">
                                <SelectValue placeholder="Все действия" />
                            </SelectTrigger>
                            <SelectContent position="popper" align="start" className="min-w-[180px]">
                                {actionOptions.map((option) => (
                                    <SelectItem key={option.value || "all"} value={option.value || "all"}>
                                        {option.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    {actionFilter && (
                        <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground" onClick={() => { setActionFilter(undefined); setPage(1); }}>
                            <X className="h-3 w-3" />
                        </Button>
                    )}
                </div>

                {/* Период */}
                <div className="flex items-center border rounded-md bg-background shrink-0 h-9">
                    <Popover>
                        <PopoverTrigger asChild>
                            <Button variant="ghost" className={`w-[220px] justify-start text-left font-normal px-3 h-full ${!dateRange?.from && "text-muted-foreground"}`}>
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {dateRange?.from ? (
                                    dateRange.to ? (
                                        <>{format(dateRange.from, "dd.MM.yyyy", { locale: ru })} — {format(dateRange.to, "dd.MM.yyyy", { locale: ru })}</>
                                    ) : (
                                        format(dateRange.from, "dd.MM.yyyy", { locale: ru })
                                    )
                                ) : (
                                    <span>Выберите период</span>
                                )}
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                            <div className="p-3 px-4">
                                <Calendar
                                    mode="range"
                                    defaultMonth={dateRange?.from}
                                    selected={dateRange}
                                    onSelect={(range) => { setDateRange(range); setPage(1); }}
                                    numberOfMonths={2}
                                    locale={ru}
                                    className="[--cell-size:2rem] [&_.rdp-month]:w-full [&_.rdp-table]:w-full [&_.rdp-head_cell]:w-7 [&_.rdp-head_cell]:text-[0.65rem] [&_.rdp-cell]:w-7 [&_.rdp-cell]:h-7 [&_.rdp-cell]:p-0.5 [&_.rdp-day]:w-7 [&_.rdp-day]:h-7 [&_.rdp-day]:text-[0.7rem] [&_.rdp-caption_label]:text-xs [&_.rdp-caption_label]:font-medium [&_.rdp-month_caption]:mb-1 [&_.rdp-months]:gap-4 [&_.rdp-row]:gap-0.5 [&_.rdp-day_range_start]:rounded-l-md [&_.rdp-day_range_end]:rounded-r-md"
                                />
                            </div>
                        </PopoverContent>
                    </Popover>
                    {dateRange?.from && (
                        <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground mr-1" onClick={() => { setDateRange(undefined); setPage(1); }}>
                            <X className="h-4 w-4" />
                        </Button>
                    )}
                </div>

                {/* Сброс всех фильтров */}
                {(userEmailFilter || entityTypeFilter || entityIdFilter || actionFilter || dateRange?.from) && (
                    <Button
                        variant="ghost"
                        className="text-muted-foreground hover:text-foreground h-9 ml-auto"
                        onClick={() => {
                            setUserEmailFilter(undefined);
                            setEntityTypeFilter(undefined);
                            setEntityIdFilter(undefined);
                            setActionFilter(undefined);
                            setDateRange(undefined);
                            setPage(1);
                        }}
                    >
                        <X className="h-4 w-4 mr-1" /> Сбросить все
                    </Button>
                )}
            </div>

            {/* Таблица */}
            {isLoading ? (
                <div className="text-center py-8 flex-1">Загрузка...</div>
            ) : items.length ? (
                /* ✅ Увеличили высоту: 350px (таблица стала выше) */
                <div className="w-full overflow-x-auto overflow-y-auto h-[calc(100dvh-350px)] rounded-md border relative">
                    <Table className="table-fixed w-full min-w-[800px]">
                        <TableHeader className="bg-background border-b sticky top-0 z-20 shadow-sm h-[37px]">
                            <TableRow className="hover:bg-transparent">
                                <TableHead className="w-[15%] font-semibold text-foreground">Пользователь</TableHead>
                                <TableHead className="w-[10%] font-semibold text-foreground">Тип</TableHead>
                                <TableHead className="w-[15%] font-semibold text-foreground">Объект</TableHead>
                                <TableHead className="w-[10%] font-semibold text-foreground">Действие</TableHead>
                                <TableHead className="w-[40%] font-semibold text-foreground">Изменения</TableHead>
                                <TableHead className="w-[10%] font-semibold text-foreground">Время</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody className={isFetching && !isLoading ? "opacity-60 transition-opacity" : ""}>
                            {items.map((change: any, index: number, array: any[]) => {
                                const currentDate = new Date(change.created_at).toLocaleDateString("ru-RU", {
                                    day: "numeric", month: "long", year: "numeric"
                                });
                                const prevDate = index > 0
                                    ? new Date(array[index - 1].created_at).toLocaleDateString("ru-RU", {
                                        day: "numeric", month: "long", year: "numeric"
                                    })
                                    : null;
                                const showDateHeader = currentDate !== prevDate;

                                return (
                                    <React.Fragment key={change.id}>
                                        {showDateHeader && (
                                            /* ✅ Sticky для даты работает, так как нет вложенных overflow-auto */
                                            <TableRow className="bg-muted hover:bg-muted border-y sticky top-[37px] z-10 shadow-sm">
                                                <TableCell colSpan={6} className="py-2 px-4 font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                                                    {currentDate}
                                                </TableCell>
                                            </TableRow>
                                        )}

                                        <TableRow>
                                            <TableCell className="align-top truncate" title={change.user_email || "Система"}>
                                                {change.user_email || "Система"}
                                            </TableCell>
                                            <TableCell className="align-top truncate">
                                                {getEntityTypeName(change.entity_type)}
                                            </TableCell>
                                            <TableCell className="align-top truncate" title={change.entity_name || change.entity_id}>
                                                {change.entity_name || change.entity_id}
                                            </TableCell>
                                            <TableCell className="align-top">
                                                {renderActionBadge(change.action)}
                                            </TableCell>
                                            <TableCell className="align-top break-words whitespace-normal border-l">
                                                {change.changes ? (
                                                    <AuditChangesCell changes={change.changes as Record<string, any>} action={change.action} />
                                                ) : (
                                                    <span className="text-muted-foreground">Нет изменений</span>
                                                )}
                                            </TableCell>
                                            <TableCell className="align-top whitespace-nowrap text-xs">
                                                {new Date(change.created_at).toLocaleTimeString("ru-RU", { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                                            </TableCell>
                                        </TableRow>
                                    </React.Fragment>
                                );
                            })}
                        </TableBody>
                    </Table>
                </div>
            ) : (
                <div className="flex flex-col items-center justify-center flex-1 text-muted-foreground">
                    <Search className="h-12 w-12 mb-4 opacity-20" />
                    <p className="text-lg font-medium">Логов не найдено</p>
                    <p className="text-sm">Попробуйте изменить параметры фильтра или периода</p>
                </div>
            )}

            {/* Пагинация */}
            <div className="shrink-0">
                <AuditPagination
                    page={page}
                    pageSize={pageSize}
                    total={total}
                    isFetching={isFetching}
                    jumpInput={jumpInput}
                    onPageChange={setPage}
                    onPageSizeChange={(val) => { setPageSize(Number(val)); setPage(1); }}
                    onJumpInputChange={setJumpInput}
                />
            </div>
        </div>
    );
};