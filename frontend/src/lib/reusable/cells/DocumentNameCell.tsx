// frontend/src/lib/reusable/cells/DocumentNameCell.tsx
import { Lock } from "lucide-react";
import { withTooltip } from "@/lib/reusable/withTooltip";

interface DocumentNameCellProps {
    /** Номер/название документа. null/undefined → «Без номера». */
    value: string | null | undefined;
    /** Заблокирован другим пользователем — показать замок. */
    isLocked?: boolean;
    /** Клик по названию — открыть редактирование. */
    onEdit: () => void;
    /** Fallback при пустом значении. По умолчанию «Без номера». */
    fallback?: string;
}

/**
 * ✅ Название-ссылка документа (Правило №39): кнопка + Lock при блокировке.
 * Тултип — только если текст не «—» и не пустой.
 */
export const DocumentNameCell = ({
    value,
    isLocked = false,
    onEdit,
    fallback = "Без номера",
}: DocumentNameCellProps) => {
    const text = value ?? fallback;
    return withTooltip(
        <button
            type="button"
            onClick={onEdit}
            className="text-left text-link hover:underline font-medium truncate block w-full"
        >
            {isLocked && <Lock className="inline h-3 w-3 mr-1 text-amber-500" />}
            {text}
        </button>,
        text,
    );
};