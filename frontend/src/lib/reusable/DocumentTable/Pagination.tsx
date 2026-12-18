import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Loader2,
    ChevronLeft,
    ChevronRight,
    ChevronsLeft,
    ChevronsRight,
} from "lucide-react";

const PAGE_SIZE_OPTIONS: readonly number[] = [10, 15, 25, 50, 100];
const MAX_VISIBLE_PAGES = 7;
type PageItem = number | "gap-left" | "gap-right";

const buildPageItems = (current: number, total: number): PageItem[] => {
    if (total <= MAX_VISIBLE_PAGES) {
        return Array.from({ length: total }, (_, index) => index + 1);
    }
    const windowStart: number = Math.max(2, Math.min(current - 1, total - 4));
    const windowEnd: number = Math.min(total - 1, Math.max(current + 1, 5));

    const items: PageItem[] = [1];
    if (windowStart > 2) items.push("gap-left");
    for (let value = windowStart; value <= windowEnd; value += 1) {
        items.push(value);
    }
    if (windowEnd < total - 1) items.push("gap-right");
    items.push(total);
    return items;
};

// ✅ Переименовали интерфейс
interface PaginationProps {
    page: number;
    pageSize: number;
    total: number;
    isFetching: boolean;
    jumpInput: string;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: string) => void;
    onJumpInputChange: (value: string) => void;
}

// ✅ Переименовали компонент
export const Pagination = ({
    page,
    pageSize,
    total,
    isFetching,
    jumpInput,
    onPageChange,
    onPageSizeChange,
    onJumpInputChange,
}: PaginationProps) => {
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const currentPage = Math.min(page, totalPages);
    const isFirstPage = currentPage <= 1;
    const isLastPage = currentPage >= totalPages;

    const rangeStart = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
    const rangeEnd = Math.min(currentPage * pageSize, total);
    const pageItems = buildPageItems(currentPage, totalPages);

    const handleJumpSubmit = (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const parsed = parseInt(jumpInput, 10);
        if (isNaN(parsed)) {
            onJumpInputChange("");
            return;
        }
        const clamped = Math.min(Math.max(parsed, 1), totalPages);
        onPageChange(clamped);
        onJumpInputChange("");
    };

    return (
        <div className="grid w-full grid-cols-1 lg:grid-cols-[1fr_auto_1fr] items-center gap-y-3 lg:gap-x-4 mt-4 pt-2 border-t">
            {/* Левая колонка: «Показано …» — как раньше слева */}
            <div className="flex items-center justify-center lg:justify-start gap-2 text-xs text-muted-foreground w-full lg:w-auto">
                {isFetching && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />}
                <span className="tabular-nums whitespace-nowrap">
                    {total === 0 ? (
                        "Нет записей"
                    ) : (
                        <>Показано <span className="font-medium text-foreground">{rangeStart}–{rangeEnd}</span> из <span className="font-medium text-foreground">{total}</span></>
                    )}
                </span>
            </div>

            {/* Центральная колонка: пагинация + size + jump */}
            <div className="flex flex-wrap items-center justify-center gap-2 md:gap-3 w-full lg:w-auto">
                <div className="flex items-center gap-2">
                    <span className="hidden sm:inline text-[10px] lg:text-xs text-muted-foreground whitespace-nowrap">
                        Строк на странице
                    </span>
                    <span className="sm:hidden text-[10px] text-muted-foreground whitespace-nowrap">
                        Строк
                    </span>
                    <Select value={String(pageSize)} onValueChange={onPageSizeChange}>
                        <SelectTrigger className="h-8 w-[60px] lg:w-[72px] text-xs px-2">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent position="popper" sideOffset={4} className="min-w-[60px] lg:min-w-[72px]">
                            {PAGE_SIZE_OPTIONS.map((option) => (
                                <SelectItem key={option} value={String(option)} className="text-xs">{option}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>

                <nav aria-label="Постраничная навигация" className="flex items-center gap-0.5 sm:gap-1">
                    <Button variant="outline" size="icon" className="hidden sm:flex h-8 w-8" onClick={() => onPageChange(1)} disabled={isFirstPage} title="Первая страница">
                        <ChevronsLeft className="h-4 w-4" />
                    </Button>

                    <Button variant="outline" size="icon" className="flex h-8 w-8" onClick={() => onPageChange(currentPage - 1)} disabled={isFirstPage} title="Предыдущая страница">
                        <ChevronLeft className="h-4 w-4" />
                    </Button>

                    <div className="flex sm:hidden items-center justify-center px-1">
                        <span className="text-[10px] font-medium tabular-nums">{currentPage}/{totalPages}</span>
                    </div>

                    <div className="hidden sm:flex items-center gap-1">
                        {pageItems.map((item) =>
                            typeof item === "number" ? (
                                <Button key={item} variant={item === currentPage ? "default" : "ghost"} size="icon" className="h-8 min-w-8 px-1.5 text-xs tabular-nums" onClick={() => onPageChange(item)}>
                                    {item}
                                </Button>
                            ) : (
                                <span key={item} className="flex h-8 w-6 items-center justify-center text-xs text-muted-foreground select-none">…</span>
                            ),
                        )}
                    </div>

                    <Button variant="outline" size="icon" className="flex h-8 w-8" onClick={() => onPageChange(currentPage + 1)} disabled={isLastPage} title="Следующая страница">
                        <ChevronRight className="h-4 w-4" />
                    </Button>

                    <Button variant="outline" size="icon" className="hidden sm:flex h-8 w-8" onClick={() => onPageChange(totalPages)} disabled={isLastPage} title="Последняя страница">
                        <ChevronsRight className="h-4 w-4" />
                    </Button>
                </nav>

                <form onSubmit={handleJumpSubmit} className="flex items-center gap-1.5">
                    <label htmlFor="audit-jump-page" className="text-[10px] lg:text-xs text-muted-foreground whitespace-nowrap">Перейти</label>
                    <Input
                        id="audit-jump-page"
                        value={jumpInput}
                        onChange={(e) => onJumpInputChange(e.target.value.replace(/\D/g, ""))}
                        inputMode="numeric"
                        autoComplete="off"
                        placeholder={String(currentPage)}
                        disabled={totalPages <= 1}
                        className="h-8 w-10 lg:w-14 text-center text-[10px] lg:text-xs tabular-nums px-1"
                    />
                </form>
            </div>

            {/* Правая колонка — резерв, чтобы центр был ровно по середине */}
            <div className="hidden lg:block" aria-hidden="true" />
        </div>
    );
};