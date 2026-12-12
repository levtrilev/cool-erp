// frontend/src/core/audit/components/AuditDataCards.tsx

import React from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { AuditChangesCell } from "../AuditChangesCell";
import type { AuditDataItem } from "../schemas";
import { getAuditGroupDate, formatAuditTime, getEntityTypeName } from "../audit.utils";

const renderActionBadge = (action: string) => {
    switch (action) {
        case "create":
            return <span className="flex items-center gap-1 text-green-600 font-medium text-sm"><Plus className="h-4 w-4" /> Создание</span>;
        case "update":
            return <span className="flex items-center gap-1 text-blue-600 font-medium text-sm"><Pencil className="h-4 w-4" /> Обновление</span>;
        case "delete":
            return <span className="flex items-center gap-1 text-red-600 font-medium text-sm"><Trash2 className="h-4 w-4" /> Удаление</span>;
        default:
            return <span className="text-sm">{action}</span>;
    }
};

interface AuditDataCardsProps {
    items: AuditDataItem[];
    isFetching: boolean;
    isLoading: boolean;
}

export const AuditDataCards = ({ items, isFetching, isLoading }: AuditDataCardsProps) => {
    return (
        <div
            className={`w-full overflow-y-auto max-h-[calc(100dvh-420px)] min-h-[300px] rounded-md space-y-3 pb-4 ${isFetching && !isLoading ? "opacity-60 transition-opacity" : ""
                }`}
        >
            {items.map((change, index, array) => {
                const currentDate = getAuditGroupDate(change.created_at);
                const prevDate = index > 0 ? getAuditGroupDate(array[index - 1].created_at) : null;
                const showDateHeader = currentDate !== prevDate;

                return (
                    <React.Fragment key={change.id}>
                        {showDateHeader && (
                            <div className="sticky top-0 z-10 py-2 px-1 font-semibold text-muted-foreground text-xs uppercase tracking-wider bg-background border-b">
                                {currentDate}
                            </div>
                        )}
                        <div className="bg-card text-card-foreground border rounded-lg p-3 shadow-sm flex flex-col gap-3">
                            {/* Шапка карточки: Кто и Когда */}
                            <div className="flex justify-between items-start gap-2 border-b pb-2">
                                <div className="flex flex-col gap-0.5">
                                    <span className="font-medium text-sm truncate" title={change.user_email || "Система"}>
                                        {change.user_email || "Система"}
                                    </span>
                                    <span className="text-[11px] text-muted-foreground">
                                        {getEntityTypeName(change.entity_type)}: {change.entity_name || change.entity_id}
                                    </span>
                                </div>
                                <span className="text-xs text-muted-foreground whitespace-nowrap">
                                    {formatAuditTime(change.created_at)}
                                </span>
                            </div>

                            {/* Действие */}
                            <div>
                                {renderActionBadge(change.action)}
                            </div>

                            {/* Изменения */}
                            <div className="bg-muted/30 p-2 rounded-md">
                                {change.changes ? (
                                    <AuditChangesCell changes={change.changes} action={change.action} />
                                ) : (
                                    <span className="text-muted-foreground text-xs">Нет изменений</span>
                                )}
                            </div>
                        </div>
                    </React.Fragment>
                );
            })}
        </div>
    );
};