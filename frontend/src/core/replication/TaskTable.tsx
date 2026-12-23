// Таблица задач (L3, ТЗ §6.5): статусы, попытки, переход «задача → документ».
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Eye } from "lucide-react";
import { useListPausesReplicationPausesGet } from "@/api/generated/replication-admin/replication-admin";
import type { TaskItemSchema } from "@/api/generated/coolERP.schemas";
import {
  formatDateTime,
  isTaskStuck,
  isViewableDocumentType,
  statusLabel,
  STATUS_BADGE_CLASS,
} from "./replication.constants";

interface Props {
  items: TaskItemSchema[];
  total: number;
  page: number;
  size: number;
  onPageChange: (page: number) => void;
  loading?: boolean;
  /** Открытие карточки документа (переход «задача → документ» на месте). */
  onOpenDocument: (task: TaskItemSchema) => void;
}

export const TaskTable = ({
  items,
  total,
  page,
  size,
  onPageChange,
  loading,
  onOpenDocument,
}: Props) => {
  const pages = Math.max(1, Math.ceil(total / size));

  // Задачи под паузой не подсвечиваются как «зависшие» (ТЗ §6.4 — бэкенд
  // исключает paused из stuck; hook общий с PauseControls, данные из кэша)
  const { data: pausesData } = useListPausesReplicationPausesGet();
  const pausedKeys = new Set(
    (pausesData?.data ?? []).map(
      (p) => `${p.tenant_id}|${p.aggregate_type}|${p.target_domain}`,
    ),
  );

  return (
    <div className="space-y-2">
      <div className="rounded-md border overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Тип документа</TableHead>
              <TableHead>Домен-получатель</TableHead>
              <TableHead>Операция</TableHead>
              <TableHead>Статус</TableHead>
              <TableHead>Попытки</TableHead>
              <TableHead>Создана</TableHead>
              <TableHead>Обработана</TableHead>
              <TableHead>Документ</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted-foreground">
                  Загрузка…
                </TableCell>
              </TableRow>
            )}
            {!loading && items.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted-foreground">
                  Задач нет
                </TableCell>
              </TableRow>
            )}
            {!loading &&
              items.map((task) => {
                const paused =
                  task.tenant_id !== null &&
                  pausedKeys.has(
                    `${task.tenant_id}|${task.aggregate_type}|${task.target_domain}`,
                  );
                const stuck = isTaskStuck(task) && !paused;
                return (
                  <TableRow
                    key={task.id}
                    className={stuck ? "bg-red-50/50" : undefined}
                  >
                    <TableCell className="font-medium">
                      {task.aggregate_type}
                    </TableCell>
                    <TableCell>{task.target_domain}</TableCell>
                    <TableCell>{task.operation}</TableCell>
                    <TableCell>
                      <Badge className={STATUS_BADGE_CLASS[task.status] ?? ""}>
                        {statusLabel(task.status)}
                        {stuck && " (зависла)"}
                      </Badge>
                      {task.last_error && (
                        <div
                          className="mt-1 max-w-48 truncate text-xs text-muted-foreground"
                          title={task.last_error}
                        >
                          {task.last_error}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>{task.attempts}</TableCell>
                    <TableCell>{formatDateTime(task.created_at)}</TableCell>
                    <TableCell>{formatDateTime(task.processed_at)}</TableCell>
                    <TableCell>
                      {task.aggregate_id &&
                      isViewableDocumentType(task.aggregate_type) ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onOpenDocument(task)}
                          title="Открыть документ"
                        >
                          <Eye className="mr-1 h-3 w-3" />
                          Открыть
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
          </TableBody>
        </Table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            Назад
          </Button>
          <span>
            {page} / {pages} (всего {total})
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => onPageChange(page + 1)}
          >
            Вперёд
          </Button>
        </div>
      )}
    </div>
  );
};
