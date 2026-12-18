// frontend/src/lib/reusable/cells/DateCell.tsx

interface DateCellProps {
    /** ISO-строка или null/undefined. */
    iso: string | null | undefined;
    /** Показывать время (дата + время) или только дату. */
    withTime?: boolean;
    /** Класс для обёртки (например, text-xs text-muted-foreground). */
    className?: string;
}

const DATE_FORMATTER = new Intl.DateTimeFormat("ru-RU");
const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
});

/**
 * ✅ Дата/дата-время с «—» при пустом (гайд п.5).
 * Форматтеры — module-level (не создаются на каждый рендер).
 */
export const DateCell = ({ iso, withTime = false, className = "" }: DateCellProps) => {
    if (!iso) return <span className={className}>—</span>;
    const date = new Date(iso);
    const text = withTime ? DATE_TIME_FORMATTER.format(date) : DATE_FORMATTER.format(date);
    return <span className={className}>{text}</span>;
};
