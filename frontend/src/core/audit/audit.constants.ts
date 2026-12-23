// frontend/src/core/audit/audit.constants.ts
export const ACCESS_ACTION_LABELS: Record<string, string> = {
  login: "Вход",
  logout: "Выход",
  access_denied: "Доступ запрещён",
};

export const ACCESS_STATUS_LABELS: Record<string, string> = {
  success: "Успешно",
  fail: "Ошибка",
};

export const DATA_ACTION_LABELS: Record<string, string> = {
  create: "Создание",
  update: "Обновление",
  delete: "Удаление",
};

export const ENTITY_TYPE_LABELS: Record<string, string> = {
  note: "Заметки",
  section: "Разделы",
  user: "Пользователи",
  role: "Роли",
  goods: "Товары",
  warehouse: "Склады",
  tenant: "Организации",
  doctype: "Типы документов",
  company: "Контрагенты",
  region: "Регионы",
  sales_order: "Заказы продаж",
  sales_item_type: "Типы номенклатуры",
  domain: "Домены",
};

/**
 * Поля-списки (для `AuditChangesCell`): рендерятся построчно с бейджами +/−.
 * Значения должны совпадать с `PRETTY_NAMES` на бэкенде (audit/constants.py).
 */
export const LIST_FIELDS: string[] = [
  "Полномочия",
  "Разделы",
  "Пользователи",
  "Теги",
  "Спецификация",
  "Доступно организациям",
  "Роли",
];

/** ✅ Опции для фильтра «Тип сущности» — производим от ENTITY_TYPE_LABELS (гайд п.9). */
export const ENTITY_TYPE_OPTIONS = Object.entries(ENTITY_TYPE_LABELS).map(
  ([value, label]) => ({ value, label }),
);

/** ✅ Опции для фильтра «Действие» (data audit) — производим от DATA_ACTION_LABELS. */
export const DATA_ACTION_OPTIONS = Object.entries(DATA_ACTION_LABELS).map(
  ([value, label]) => ({ value, label }),
);

/** ✅ Опции для фильтра «Действие» (access audit) — производим от ACCESS_ACTION_LABELS. */
export const ACCESS_ACTION_OPTIONS = Object.entries(ACCESS_ACTION_LABELS).map(
  ([value, label]) => ({ value, label }),
);

/** ✅ Опции для фильтра «Статус» (access audit) — производим от ACCESS_STATUS_LABELS. */
export const ACCESS_STATUS_OPTIONS = Object.entries(ACCESS_STATUS_LABELS).map(
  ([value, label]) => ({ value, label }),
);

/**
 * ✅ as const — id выводятся как literal → TableColumnId (гайд п.9).
 * Осознанно: колонка «Действия» не ресайзится (в audit — нет колонки actions).
 */
export const ACCESS_COLUMNS = [
  { id: "user_email", initialWidth: 250, minWidth: 200 },
  { id: "action", initialWidth: 150, minWidth: 130 },
  { id: "status", initialWidth: 120, minWidth: 100 },
  { id: "ip_address", initialWidth: 150, minWidth: 120 },
  { id: "created_at", initialWidth: 120, minWidth: 100 },
] as const;

export const DATA_COLUMNS = [
  { id: "user_email", initialWidth: 200, minWidth: 150 },
  { id: "entity_type", initialWidth: 120, minWidth: 100 },
  { id: "entity_name", initialWidth: 180, minWidth: 150 },
  { id: "action", initialWidth: 130, minWidth: 120 },
  { id: "changes", minWidth: 400 },
  { id: "created_at", initialWidth: 100, minWidth: 80 },
] as const;