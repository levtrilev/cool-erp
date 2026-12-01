import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";

const formatAuditValue = (val: any) => {
    if (val === null || val === undefined || val === "") return "пусто";
    if (Array.isArray(val)) {
        if (val.length === 0) return "пусто";
        return val.join(", ");
    }
    if (typeof val === "object") return JSON.stringify(val);
    return String(val);
};

const LIST_FIELDS = ["Полномочия", "Разделы", "Пользователи", "Теги", "Спецификация",
    "Доступно организациям", "Роли"];

export const AuditChangesCell = ({
    changes,
    action,
}: {
    changes: Record<string, any>;
    action: string;
}) => {
    const [isExpanded, setIsExpanded] = useState(false);

    const entries = Object.entries(changes).filter(([_, val]) => {
        if (action === "delete") return true;
        const oldStr = String(val?.old || "").trim();
        const newStr = String(val?.new || "").trim();
        return oldStr !== newStr;
    });

    const LIMIT = 3;
    const hasMore = entries.length > LIMIT;
    const visibleEntries = isExpanded ? entries : entries.slice(0, LIMIT);

    // Универсальная функция для рендера одной строки с бейджем
    const renderBadgeRow = (line: string, kind: "add" | "remove", idx: number) => {
        let content = line.replace(/\[Добавлено\] |\[Удалено\] /, "");

        // Отрезаем ID (он в конце в скобках или квадратных скобках)
        const idMatch = content.match(/\s*[\[\(]ID: [^\]\)]+[\]\)]$/);
        const idText = idMatch ? idMatch[0].trim() : null;
        if (idMatch) content = content.replace(idMatch[0], "").trim();

        const bracketIndex = content.indexOf(" (");
        let doc = content;
        let rights = null;

        if (bracketIndex !== -1) {
            doc = content.substring(0, bracketIndex);
            rights = content.substring(bracketIndex + 2, content.length - 1);
        } else {
            const colonIndex = content.indexOf(": ");
            if (colonIndex !== -1 && !content.includes("Кол-во")) {
                doc = content.substring(0, colonIndex);
                rights = content.substring(colonIndex + 2);
            }
        }

        return (
            <div key={`${kind}-${idx}`} className="flex items-start gap-2 pl-1 py-0.5 w-full">
                <Badge
                    variant={kind === "remove" ? "destructive" : "default"}
                    className={
                        kind === "add"
                            ? "bg-green-600 text-white text-[9px] px-1 py-0 h-4 mt-0.5 shrink-0"
                            : "text-[9px] px-1 py-0 h-4 mt-0.5 shrink-0"
                    }
                >
                    {kind === "add" ? "+" : "-"}
                </Badge>
                <div className="text-[11px] flex-1 flex items-center justify-between gap-2 w-full">
                    <div className="flex items-center flex-wrap gap-1">
                        {/* ✅ ТОВАР: белый фон внутри обводки */}
                        <span className="font-mono bg-white dark:bg-background text-foreground px-1.5 py-0.5 rounded border border-border shadow-sm text-[10px]">
                            {doc}
                        </span>
                        {/* ✅ ХАРАКТЕРИСТИКИ: без обводки */}
                        {rights && (
                            <span className={kind === "add" ? "text-green-600 dark:text-green-400" : "text-muted-foreground"}>
                                ({rights})
                            </span>
                        )}
                    </div>
                    {/* ✅ ID: всегда справа, мелкий и прозрачный */}
                    {idText && (
                        <span className="text-[9px] text-muted-foreground/40 font-mono shrink-0 ml-auto">
                            {idText}
                        </span>
                    )}
                </div>
            </div>
        );
    };

    // Универсальная функция для рендера обычной строки (без бейджа)
    const renderPlainRow = (line: string, idx: number) => {
        let content = line;

        const idMatch = content.match(/\s*[\[\(]ID: [^\]\)]+[\]\)]$/);
        const idText = idMatch ? idMatch[0].trim() : null;
        if (idMatch) content = content.replace(idMatch[0], "").trim();

        const bracketIndex = content.indexOf(" (");
        let doc = content;
        let rights = null;

        if (bracketIndex !== -1) {
            doc = content.substring(0, bracketIndex);
            rights = content.substring(bracketIndex + 2, content.length - 1);
        } else {
            const colonIndex = content.indexOf(": ");
            if (colonIndex !== -1 && !content.includes("Кол-во")) {
                doc = content.substring(0, colonIndex);
                rights = content.substring(colonIndex + 2);
            }
        }

        return (
            <div key={`plain-${idx}`} className="flex items-start gap-2 pl-1 py-0.5 w-full">
                <div className="text-[11px] flex-1 flex items-center justify-between gap-2 w-full">
                    <div className="flex items-center flex-wrap gap-1">
                        <span className="font-mono bg-white dark:bg-background text-foreground px-1.5 py-0.5 rounded border border-border shadow-sm text-[10px]">
                            {doc}
                        </span>
                        {rights && <span className="text-muted-foreground">({rights})</span>}
                    </div>
                    {idText && (
                        <span className="text-[9px] text-muted-foreground/40 font-mono shrink-0 ml-auto">
                            {idText}
                        </span>
                    )}
                </div>
            </div>
        );
    };
    // Функция для вывода блока (Было / Стало / Создано / Удалено)
    const renderListBlock = (text: string, hideHeaders: boolean = false) => {
        const lines = text.split("\n").filter(Boolean);

        const removed = lines.filter((l) => l.startsWith("[Удалено]"));
        const added = lines.filter((l) => l.startsWith("[Добавлено]"));
        const changed = lines.filter((l) => !l.startsWith("[Добавлено]") && !l.startsWith("[Удалено]"));

        return (
            <div className="space-y-2">
                {/* Обычные изменения (без маркеров) */}
                {changed.length > 0 && (
                    <div className="space-y-1">
                        {changed.map((line, idx) => renderPlainRow(line, idx))}
                    </div>
                )}

                {/* Удаленные */}
                {removed.length > 0 && (
                    <div className="space-y-1">
                        {!hideHeaders && (
                            <div className="text-[10px] font-bold text-red-600 dark:text-red-400 uppercase">Удалено:</div>
                        )}
                        {removed.map((line, idx) => renderBadgeRow(line, "remove", idx))}
                    </div>
                )}

                {/* Добавленные */}
                {added.length > 0 && (
                    <div className="space-y-1">
                        {!hideHeaders && (
                            <div className="text-[10px] font-bold text-green-600 dark:text-green-400 uppercase">Добавлено:</div>
                        )}
                        {added.map((line, idx) => renderBadgeRow(line, "add", idx))}
                    </div>
                )}
            </div>
        );
    };
    return (
        <div className="space-y-1 text-xs w-full">
            <div className="w-full space-y-2">
                {visibleEntries.map(([field, val]: [string, any]) => {
                    const rawOld = val?.old;
                    const rawNew = val?.new;

                    const isNewEmpty = rawNew === null || rawNew === undefined || rawNew === "";
                    const isOldEmpty = rawOld === null || rawOld === undefined || rawOld === "";
                    const oldVal = formatAuditValue(rawOld);
                    const newVal = formatAuditValue(rawNew);

                    const isListField = LIST_FIELDS.includes(field);
                    const isLongField = isListField || newVal.includes("\n") || oldVal.includes("\n");

                    return (
                        <div key={field} className="flex flex-col gap-1 py-1.5 border-b border-border last:border-0 last:pb-0">
                            <div className="font-semibold text-foreground">{field}:</div>

                            {isLongField ? (
                                <div className="pl-1 space-y-2">
                                    {/* БЛОК БЫЛО (для update и delete) */}
                                    {(action === "update" || action === "delete") && !isOldEmpty && (
                                        <div className="bg-muted/50 p-2 rounded border border-border">
                                            <div className="flex justify-end mb-1">
                                                <span className="text-[10px] font-bold text-muted-foreground uppercase">
                                                    {action === "delete" ? "Удалено" : "Было"}
                                                </span>
                                            </div>
                                            {/* ✅ hideHeaders = true, чтобы не дублировать "Удалено:" */}
                                            {renderListBlock(oldVal, true)}
                                        </div>
                                    )}

                                    {/* БЛОК СТАЛО (только для update) */}
                                    {action === "update" && !isNewEmpty && (
                                        <div className="bg-green-50 dark:bg-green-950/20 p-2 rounded border border-green-200 dark:border-green-900">
                                            <div className="flex justify-end mb-1">
                                                <span className="text-[10px] font-bold text-green-700 dark:text-green-400 uppercase">Стало</span>
                                            </div>
                                            {renderListBlock(newVal, true)}
                                        </div>
                                    )}

                                    {/* БЛОК СОЗДАНО (только для create) */}
                                    {action === "create" && !isNewEmpty && (
                                        <div className="bg-green-50 dark:bg-green-950/20 p-2 rounded border border-green-200 dark:border-green-900">
                                            <div className="flex justify-end mb-1">
                                                <span className="text-[10px] font-bold text-green-700 dark:text-green-400 uppercase">Создано</span>
                                            </div>
                                            {renderListBlock(newVal, true)}
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="flex flex-wrap items-center gap-2 pl-1">
                                    {(action === "update" || action === "delete") && !isOldEmpty && (
                                        <span className="text-muted-foreground text-[11px] break-all">{oldVal}</span>
                                    )}
                                    {action === "update" && !isOldEmpty && (
                                        <ArrowRight className="h-3 w-3 text-muted-foreground shrink-0" />
                                    )}
                                    <div className="break-words">
                                        {action === "update" ? (
                                            isNewEmpty ? (
                                                <Badge variant="destructive" className="text-[9px] px-1 py-0 h-4">Удалено</Badge>
                                            ) : (
                                                <span className="text-green-600 dark:text-green-400 font-medium whitespace-pre-line">{newVal}</span>
                                            )
                                        ) : action === "create" ? (
                                            !isNewEmpty && <span className="text-green-600 dark:text-green-400 font-medium whitespace-pre-line">{newVal}</span>
                                        ) : null}
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>

            {hasMore && (
                <Button
                    variant="link"
                    size="sm"
                    className="text-xs h-6 px-0 text-muted-foreground hover:text-foreground mt-1 font-semibold"
                    onClick={() => setIsExpanded((v) => !v)}
                >
                    {isExpanded ? "Свернуть" : `Показать все (${entries.length - LIMIT})`}
                </Button>
            )}
        </div>
    );
};