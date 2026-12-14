// frontend/src/lib/reusable/tableLocate.utils.ts

/**
 * Поиск записи по страницам таблицы (для навигации после сохранения).
 *
 * Generic-версия: не знает о конкретной сущности. Бизнес-код передаёт
 * `fetchPage` — функцию, которая зовёт свой сгенерированный Orval-хук
 * с `skip`/`limit` и возвращает `{ data: { items, total } }`.
 *
 * Используется в NotesPage, WarehousesPage и любой другой табличной странице,
 * чтобы после сохранения определить, на какой странице оказалась запись.
 */

/** Размер чанка при поиске записи (компромисс: меньше запросов / меньше памяти). */
export const LOCATE_CHUNK_SIZE = 500;

/** Предохранитель: не сканировать больше N записей. */
export const LOCATE_MAX_RECORDS = 20000;

/** Позиция записи в отфильтрованном списке. */
export interface RecordLocation {
  /** Номер страницы (1-based). */
  page: number;
  /** Позиция в списке (1-based, сквозная). */
  position: number;
}

/** Минимальный контракт записи: нужен только `id`. */
export interface LocateRecordItem {
  id: string;
}

/** Ответ `fetchPage` — совместим с Orval `ApiResponse<T>`. */
export interface LocateRecordPage<T extends LocateRecordItem> {
  data?: {
    items?: T[];
    total?: number;
  } | null;
}

export interface LocateRecordOptions<T extends LocateRecordItem> {
  /** ID искомой записи. */
  id: string;
  /** Функция загрузки страницы (зовёт бизнес-хук с skip/limit). */
  fetchPage: (params: {
    skip: number;
    limit: number;
  }) => Promise<LocateRecordPage<T>>;
  /** Размер страницы в UI (для пересчёта абсолютного индекса в номер страницы). */
  pageSize: number;
  /** Размер чанка; по умолчанию `LOCATE_CHUNK_SIZE`. */
  chunkSize?: number;
  /** Предохранитель; по умолчанию `LOCATE_MAX_RECORDS`. */
  maxRecords?: number;
}

/**
 * Ищет запись по ID, перебирая чанки.
 *
 * Возвращает `{ page, position }` или `null`, если запись не найдена
 * (например, не подходит под фильтры или удалена).
 */
export const locateRecord = async <T extends LocateRecordItem>(
  options: LocateRecordOptions<T>,
): Promise<RecordLocation | null> => {
  const {
    id,
    fetchPage,
    pageSize,
    chunkSize = LOCATE_CHUNK_SIZE,
    maxRecords = LOCATE_MAX_RECORDS,
  } = options;

  let skip = 0;
  let total: number = Number.POSITIVE_INFINITY;

  while (skip < Math.min(total, maxRecords)) {
    const response = await fetchPage({ skip, limit: chunkSize });
    const payload = response?.data;
    const chunk: T[] = payload?.items ?? [];
    total = payload?.total ?? chunk.length;

    const index: number = chunk.findIndex((item) => item.id === id);
    if (index !== -1) {
      const absoluteIndex: number = skip + index;
      return {
        page: Math.floor(absoluteIndex / pageSize) + 1,
        position: absoluteIndex + 1,
      };
    }
    if (chunk.length < chunkSize) break;
    skip += chunk.length;
  }
  return null;
};