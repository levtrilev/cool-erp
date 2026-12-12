// frontend/src/core/audit/components/AuditAccessCards.tsx

import React from "react";
import { LogIn, LogOut, ShieldAlert } from "lucide-react";
import type { AuditAccessItem } from "../schemas";
import { getAuditGroupDate, formatAuditTime } from "../audit.utils";

interface AuditAccessCardsProps {
    items: AuditAccessItem[];
    isFetching: boolean;
    isLoading: boolean;
}

export const AuditAccessCards = ({ items, isFetching, isLoading }: AuditAccessCardsProps) => {
    return (
        <div
            className={`w-full overflow-y-auto max-h-[calc(100dvh-420px)] min-h-[300px] rounded-md space-y-3 pb-4 ${isFetching && !isLoading ? "opacity-60 transition-opacity" : ""
                }`}
        >
            {items.map((log, index, array) => {
                const currentDate = getAuditGroupDate(log.created_at);
                const prevDate = index > 0 ? getAuditGroupDate(array[index - 1].created_at) : null;
                const showDateHeader = currentDate !== prevDate;

                return (
                    <React.Fragment key={log.id}>
                        {showDateHeader && (
                            <div className="sticky top-0 z-10 py-2 px-1 font-semibold text-muted-foreground text-xs uppercase tracking-wider bg-background border-b">
                                {currentDate}
                            </div>
                        )}
                        <div className="bg-card text-card-foreground border rounded-lg p-3 shadow-sm flex flex-col gap-2">
                            <div className="flex justify-between items-start gap-2 border-b pb-2">
                                <span className="font-medium text-sm truncate" title={log.user_email || "Система"}>
                                    {log.user_email || "Система"}
                                </span>
                                <span className="text-xs text-muted-foreground whitespace-nowrap">
                                    {formatAuditTime(log.created_at)}
                                </span>
                            </div>
                            <div className="flex justify-between items-center text-sm">
                                <div>
                                    {log.action === "login" ? (
                                        <span className="flex items-center gap-1 text-green-600 font-medium">
                                            <LogIn className="h-4 w-4" /> Вход
                                        </span>
                                    ) : log.action === "logout" ? (
                                        <span className="flex items-center gap-1 text-muted-foreground">
                                            <LogOut className="h-4 w-4" /> Выход
                                        </span>
                                    ) : log.action === "access_denied" ? (
                                        <span className="flex items-center gap-1 text-red-600 font-medium">
                                            <ShieldAlert className="h-4 w-4" /> Доступ запрещён
                                        </span>
                                    ) : (
                                        log.action
                                    )}
                                </div>
                                <span className={`font-medium text-xs ${log.status === "success" ? "text-green-600" : "text-red-600"}`}>
                                    {log.status === "success" ? "Успешно" : "Ошибка"}
                                </span>
                            </div>
                            {log.ip_address && (
                                <div className="text-xs text-muted-foreground mt-1 border-t pt-1">
                                    IP: {log.ip_address}
                                </div>
                            )}
                        </div>
                    </React.Fragment>
                );
            })}
        </div>
    );
};