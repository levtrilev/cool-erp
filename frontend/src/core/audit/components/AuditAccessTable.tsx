// frontend/src/core/audit/components/AuditAccessTable.tsx

import React from "react";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { LogIn, LogOut, ShieldAlert } from "lucide-react";
import type { AuditAccessItem } from "../schemas";
import { getAuditGroupDate, formatAuditTime } from "../audit.utils";

interface AuditAccessTableProps {
    items: AuditAccessItem[];
    isFetching: boolean;
    isLoading: boolean;
}

export const AuditAccessTable = ({ items, isFetching, isLoading }: AuditAccessTableProps) => {
    return (
        <div className="w-full overflow-x-auto overflow-y-auto max-h-[calc(100dvh-353px)] min-h-[340px] rounded-md border relative">
            <Table className="w-full min-w-[800px]">
                <TableHeader className="bg-background border-b sticky top-0 z-20 shadow-sm h-[37px]">
                    <TableRow className="hover:bg-transparent">
                        <TableHead className="w-[250px] min-w-[200px] font-semibold text-foreground">Пользователь</TableHead>
                        <TableHead className="w-[150px] min-w-[130px] font-semibold text-foreground">Действие</TableHead>
                        <TableHead className="w-[120px] min-w-[100px] font-semibold text-foreground">Статус</TableHead>
                        <TableHead className="w-[150px] min-w-[120px] font-semibold text-foreground">IP</TableHead>
                        <TableHead className="w-[120px] min-w-[100px] font-semibold text-foreground">Время</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody className={isFetching && !isLoading ? "opacity-60 transition-opacity" : ""}>
                    {items.map((log, index, array) => {
                        const currentDate = getAuditGroupDate(log.created_at);
                        const prevDate = index > 0 ? getAuditGroupDate(array[index - 1].created_at) : null;
                        const showDateHeader = currentDate !== prevDate;

                        return (
                            <React.Fragment key={log.id}>
                                {showDateHeader && (
                                    <TableRow className="bg-muted hover:bg-muted border-y sticky top-[37px] z-10 shadow-sm">
                                        <TableCell colSpan={5} className="py-2 px-4 font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                                            {currentDate}
                                        </TableCell>
                                    </TableRow>
                                )}
                                <TableRow>
                                    <TableCell className="align-top truncate" title={log.user_email || "Система"}>
                                        {log.user_email || "Система"}
                                    </TableCell>
                                    <TableCell className="align-top">
                                        {log.action === "login" ? (
                                            <span className="flex items-center gap-1 text-green-600 font-medium whitespace-nowrap">
                                                <LogIn className="h-4 w-4" /> Вход
                                            </span>
                                        ) : log.action === "logout" ? (
                                            <span className="flex items-center gap-1 text-muted-foreground whitespace-nowrap">
                                                <LogOut className="h-4 w-4" /> Выход
                                            </span>
                                        ) : log.action === "access_denied" ? (
                                            <span className="flex items-center gap-1 text-red-600 font-medium whitespace-nowrap">
                                                <ShieldAlert className="h-4 w-4" /> Доступ запрещён
                                            </span>
                                        ) : (
                                            log.action
                                        )}
                                    </TableCell>
                                    <TableCell className="align-top">
                                        <span className={`font-medium whitespace-nowrap ${log.status === "success" ? "text-green-600" : "text-red-600"}`}>
                                            {log.status === "success" ? "Успешно" : "Ошибка"}
                                        </span>
                                    </TableCell>
                                    <TableCell className="align-top truncate">{log.ip_address}</TableCell>
                                    <TableCell className="align-top whitespace-nowrap text-xs">
                                        {formatAuditTime(log.created_at)}
                                    </TableCell>
                                </TableRow>
                            </React.Fragment>
                        );
                    })}
                </TableBody>
            </Table>
        </div>
    );
};