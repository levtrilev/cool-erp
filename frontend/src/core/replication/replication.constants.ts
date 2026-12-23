// Константы страницы администратора репликации (ТЗ replication_admin_ui_1.0 §6).
import type { TaskItemSchema } from "@/api/generated/coolERP.schemas";

// Типы документов, карточку которых можно открыть из интерфейса репликации
// (DocumentViewerModal; ТЗ §6.5 — переход «задача → документ» на месте).
// apiBaseUrl — базовый URL домена для снятия блокировки при F5/закрытии вкладки
// (релиз-роут: `${apiBaseUrl}/{docId}/lock`).
export interface ViewableDocumentMeta {
  entityName: string;
  apiBaseUrl: string;
}

export const VIEWABLE_DOCUMENTS: Record<string, ViewableDocumentMeta> = {
  sales_goods: { entityName: "Товар", apiBaseUrl: "/api/v1/sales/goods" },
  inv_warehouses: {
    entityName: "Склад",
    apiBaseUrl: "/api/v1/inventory/warehouses",
  },
  bp_companies: {
    entityName: "Компания",
    apiBaseUrl: "/api/v1/business-partners/companies",
  },
  sales_regions: { entityName: "Регион", apiBaseUrl: "/api/v1/sales/regions" },
  // ВНИМАНИЕ: lock-роут заказов — /api/v1/sales-orders/{id}/lock (через дефис).
  sales_orders: { entityName: "Заказ", apiBaseUrl: "/api/v1/sales-orders" },
};

export function isViewableDocumentType(aggregateType: string): boolean {
  return aggregateType in VIEWABLE_DOCUMENTS;
}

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
