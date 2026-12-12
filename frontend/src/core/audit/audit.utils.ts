// frontend/src/core/audit/audit.utils.ts

import {
  ACCESS_ACTION_LABELS,
  ACCESS_STATUS_LABELS,
  DATA_ACTION_LABELS,
  ENTITY_TYPE_LABELS,
} from "./audit.constants";

/** Человекочитаемое имя типа сущности. */
export const getEntityTypeName = (entityType: string): string =>
  ENTITY_TYPE_LABELS[entityType] ?? entityType;

/** Человекочитаемое имя действия (access). */
export const getAccessActionLabel = (action: string): string =>
  ACCESS_ACTION_LABELS[action] ?? action;

/** Человекочитаемое имя статуса (access). */
export const getAccessStatusLabel = (status: string): string =>
  ACCESS_STATUS_LABELS[status] ?? status;

/** Человекочитаемое имя действия (data). */
export const getDataActionLabel = (action: string): string =>
  DATA_ACTION_LABELS[action] ?? action;

/** Группировка по дате (для таблиц/карточек аудита). */
export const getAuditGroupDate = (createdAt: string): string =>
  new Date(createdAt).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/** Время события (для таблиц/карточек аудита). */
export const formatAuditTime = (createdAt: string): string =>
  new Date(createdAt).toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

/** Форматирование значения аудита (для `AuditChangesCell`). */
export const formatAuditValue = (val: unknown): string => {
  if (val === null || val === undefined || val === "") return "пусто";
  if (Array.isArray(val)) {
    if (val.length === 0) return "пусто";
    return val.join(", ");
  }
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
};

/** Проверка UUID (для `AuditDataTab`). */
export const isUUID = (str: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);