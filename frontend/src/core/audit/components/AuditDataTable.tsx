// frontend/src/core/audit/components/AuditDataTable.tsx

import React from "react";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { AuditChangesCell } from "../AuditChangesCell";
import type { AuditDataItem } from "../schemas";
import { getAuditGroupDate, formatAuditTime, getEntityTypeName } from "../audit.utils";

const renderActionBadge = (action: string) => {
    switch (action) {
        case "create":
            return <span className="flex items-center gap-1 text-green-600 font-medium text-sm whitespace-nowrap"><Plus className="h-4 w-4" /> Создание</span>;
        case "update":
            return <span className="flex items-center gap-1 text-blue-600 font-medium text-sm whitespace-nowrap"><Pencil className="h-4 w-4" /> Обновление</span>;
        case "delete":
            return <span className="flex items-center gap-1 text-red-600 font-medium text-sm whitespace-nowrap"><Trash2 className="h-4 w-4" /> Удаление</span>;
        default:
            return <span className="text-sm whitespace-nowrap">{action}</span>;
    }
};

interface AuditDataTableProps {
    items: AuditDataItem[];
    isFetching: boolean;
    isLoading: boolean;
}

export const AuditDataTable = ({ items, isFetching, isLoading }: AuditDataTableProps) => {
    return (
        <div className="w-full overflow-x-auto overflow-y-auto max-h-[calc(100dvh-353px)] min-h-[340px] rounded-md border relative">
            <Table className="w-full min-w-[1000px]">
                <TableHeader className="bg-background border-b sticky top-0 z-20 shadow-sm h-[37px]">
                    <TableRow className="hover:bg-transparent">
                        <TableHead className="w-[200px] min-w-[150px] font-semibold text-foreground">Пользователь</TableHead>
                        <TableHead className="w-[120px] min-w-[100px] font-semibold text-foreground">Тип</TableHead>
                        <TableHead className="w-[180px] min-w-[150px] font-semibold text-foreground">Объект</TableHead>
                        <TableHead className="w-[130px] min-w-[120px] font-semibold text-foreground">Действие</TableHead>
                        <TableHead className="min-w-[400px] font-semibold text-foreground">Изменения</TableHead>
                        <TableHead className="w-[100px] min-w-[80px] font-semibold text-foreground">Время</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody className={isFetching && !isLoading ? "opacity-60 transition-opacity" : ""}>
                    {items.map((change, index, array) => {
                        const currentDate = getAuditGroupDate(change.created_at);
                        const prevDate = index > 0 ? getAuditGroupDate(array[index - 1].created_at) : null;
                        const showDateHeader = currentDate !== prevDate;

                        return (
                            <React.Fragment key={change.id}>
                                {showDateHeader && (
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
                                    <TableCell className="align-top">
                                        {getEntityTypeName(change.entity_type)}
                                    </TableCell>
                                    <TableCell className="align-top truncate" title={change.entity_name || change.entity_id}>
                                        {change.entity_name || change.entity_id}
                                    </TableCell>
                                    <TableCell className="align-top">
                                        {renderActionBadge(change.action)}
                                    </TableCell>
                                    <TableCell className="align-top break-words whitespace-normal border-l p-2">
                                        {change.changes ? (
                                            <AuditChangesCell changes={change.changes} action={change.action} />
                                        ) : (
                                            <span className="text-muted-foreground">Нет изменений</span>
                                        )}
                                    </TableCell>
                                    <TableCell className="align-top whitespace-nowrap text-xs">
                                        {formatAuditTime(change.created_at)}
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