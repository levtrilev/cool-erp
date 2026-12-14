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
  company: "Компании",
  region: "Регионы",
  sales_order: "Заказы продаж",
  sales_item_type: "Типы номенклатуры",
  domain: "Домены",
};

export const ACCESS_COLUMNS = [
  { id: "user_email", initialWidth: 250, minWidth: 200 },
  { id: "action", initialWidth: 150, minWidth: 130 },
  { id: "status", initialWidth: 120, minWidth: 100 },
  { id: "ip_address", initialWidth: 150, minWidth: 120 },
  { id: "created_at", initialWidth: 120, minWidth: 100 },
];

export const DATA_COLUMNS = [
  { id: "user_email", initialWidth: 200, minWidth: 150 },
  { id: "entity_type", initialWidth: 120, minWidth: 100 },
  { id: "entity_name", initialWidth: 180, minWidth: 150 },
  { id: "action", initialWidth: 130, minWidth: 120 },
  { id: "changes", minWidth: 400 },
  { id: "created_at", initialWidth: 100, minWidth: 80 },
];