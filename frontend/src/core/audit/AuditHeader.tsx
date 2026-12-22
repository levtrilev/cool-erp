import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { RefreshCw, Download, History, X } from "lucide-react"; // ✅ Добавили X

interface AuditHeaderProps {
    activeTab: "access" | "data";
    onTabChange: (value: "access" | "data") => void;
    total: number;
    isFetching: boolean;
    onRefresh: () => void;
    onExport: () => void;
    isExporting?: boolean;
    activeFiltersCount?: number;
    onResetFilters?: () => void; // ✅ Новый пропс
}

export const AuditHeader = ({
    activeTab,
    onTabChange,
    total,
    isFetching,
    onRefresh,
    onExport,
    isExporting = false,
    activeFiltersCount = 0,
    onResetFilters, // ✅ Добавили
}: AuditHeaderProps) => {
    return (
        <div className="flex justify-between items-center shrink-0 gap-4 flex-wrap">
            <div className="flex items-center gap-4 flex-wrap">
                <div className="flex items-center gap-2">
                    <History className="h-7 w-7 text-primary" />
                    <h1 className="text-2xl font-bold">Аудит</h1>
                </div>

                <Tabs
                    value={activeTab}
                    onValueChange={(v) => onTabChange(v as "access" | "data")}
                >
                    <TabsList className="w-fit">
                        <TabsTrigger value="access">Логи входа</TabsTrigger>
                        <TabsTrigger value="data">Изменения данных</TabsTrigger>
                    </TabsList>
                </Tabs>

                <div className="hidden md:block text-sm text-muted-foreground">
                    Всего записей: {total}
                </div>
            </div>

            <div className="flex gap-2 w-full sm:w-auto justify-end flex-wrap items-center">
                {/* ✅ Счётчик фильтров и кнопка сброса на десктопе */}
                {activeFiltersCount > 0 && onResetFilters && (
                    <div className="hidden lg:flex items-center gap-2">
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/60 px-2.5 py-1.5 rounded-md border">
                            <span>Фильтров:</span>
                            <span className="font-semibold text-foreground">{activeFiltersCount}</span>
                        </div>
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={onResetFilters}
                            className="text-muted-foreground hover:text-foreground h-9 px-2"
                            title="Сбросить все фильтры"
                        >
                            <X className="h-4 w-4 mr-1" />
                            Сбросить
                        </Button>
                    </div>
                )}

                <Button onClick={onRefresh} variant="outline" disabled={isFetching}>
                    <RefreshCw
                        className={`h-4 w-4 mr-2 ${isFetching ? "animate-spin" : ""}`}
                    />
                    Обновить
                </Button>

                <Button
                    onClick={onExport}
                    variant="outline"
                    disabled={isExporting}
                    className={isExporting ? "opacity-70" : ""}
                >
                    <Download className="h-4 w-4 mr-2" />
                    {isExporting ? "Скачивание..." : "Экспорт"}
                </Button>
            </div>
        </div>
    );
};