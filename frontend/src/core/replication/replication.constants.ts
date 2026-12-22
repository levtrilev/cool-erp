// Константы страницы администратора репликации (ТЗ replication_admin_ui_1.0 §6).
import type { TaskItemSchema } from "@/api/generated/coolERP.schemas";

// Маршруты перехода «задача → документ» по типу документа (ТЗ §6.5).
// Доступ к документу проверяют его собственные эндпоинты/страницы.
export const DOCUMENT_ROUTES: Record<string, string> = {
  sales_goods: "/sales/goods",
  inv_warehouses: "/inventory/warehouses",
  bp_companies: "/business-partners/companies",
  sales_regions: "/sales/regions",
  sales_orders: "/sales/orders",
};

export const STATUS_LABELS: Record<string, string> = {
  pending: "Ожидает",
  waiting: "Ожидает порядка",
  processing: "Выполняется",
  completed: "Выполнено",
  failed: "Ошибка",
};

// Цвета badge по статусу (shadcn-классы)
export const STATUS_BADGE_CLASS: Record<string, string> = {
  pending: "bg-yellow-100 text-yellow-800",
  waiting: "bg-blue-100 text-blue-800",
  processing: "bg-sky-100 text-sky-800",
  completed: "bg-green-100 text-green-800",
  failed: "bg-red-100 text-red-800",
};

export function documentRouteFor(aggregateType: string): string | null {
  return DOCUMENT_ROUTES[aggregateType] ?? null;
}

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("ru-RU");
}

// Задача «зависшая» — подсветка в таблице (статус failed или старый pending/waiting)
export function isTaskStuck(
  task: TaskItemSchema,
  stuckThresholdMinutes = 60,
): boolean {
  if (task.status === "failed") return true;
  if (task.status !== "pending" && task.status !== "waiting") return false;
  const ageMinutes =
    (Date.now() - new Date(task.created_at).getTime()) / 60000;
  return ageMinutes > stuckThresholdMinutes;
}
