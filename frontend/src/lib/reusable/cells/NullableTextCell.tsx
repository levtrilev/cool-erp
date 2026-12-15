// frontend/src/lib/reusable/cells/NullableTextCell.tsx
import { withTooltip } from "@/lib/reusable/withTooltip";

interface NullableTextCellProps {
    value: string | null | undefined;
    /** Fallback при пустом. По умолчанию «—». */
    fallback?: string;
    /** Класс для обёртки (например, text-muted-foreground). */
    className?: string;
}

/**
 * ✅ Денормализованное имя/текст (Правило №42): `value || "—"` + тултип.
 * Тултип — только если текст не «—».
 */
export const NullableTextCell = ({
    value,
    fallback = "—",
    className = "",
}: NullableTextCellProps) => {
    const text = value || fallback;
    return withTooltip(
        <div className={`truncate ${className}`}>{text}</div>,
        text,
    );
};