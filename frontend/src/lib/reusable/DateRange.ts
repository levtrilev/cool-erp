import type { DateRange as ReactDayPickerDateRange } from "react-day-picker";

/**
 * Анти-коррупционный слой над react-day-picker.
 *
 * Единственное место в проекте (кроме components/ui/calendar.tsx из shadcn),
 * где допускается прямой импорт из "react-day-picker".
 * Прикладные модули импортируют тип и хелперы ТОЛЬКО отсюда.
 *
 * Зачем: мажорные версии библиотеки ломали API и форму диапазона (v8 → v9).
 * При смене версии правится этот файл, а не десятки страниц и хуков.
 */
export type DateRange = ReactDayPickerDateRange;

/**
 * Type guard: значение является диапазоном дат, а не строкой/undefined.
 * Инкапсулирует знание о форме объекта диапазона.
 */
export function isDateRange(value: unknown): value is DateRange {
  return typeof value === "object" && value !== null && "from" in value;
}

/**
 * Сериализация date-only в ISO `yyyy-MM-dd` ЛОКАЛЬНЫМИ компонентами.
 *
 * ЗАПРЕЩЕНО `date.toISOString().slice(0, 10)`: для UTC+3 локальная полночь
 * уходит на предыдущий день. Фильтры дат передаются в API строкой
 * `yyyy-MM-dd` (Правило №18, ред. 2).
 */
export function toIsoDate(date: Date): string {
  const year: number = date.getFullYear();
  const month: string = String(date.getMonth() + 1).padStart(2, "0");
  const day: string = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Разбор ISO `yyyy-MM-dd` в локальную дату (полночь локальной зоны).
 * Возвращает undefined для пустой/некорректной строки; не допускает
 * «переполнения» даты (2026-02-31 → undefined, а не 3 марта).
 */
export function fromIsoDate(iso: string | null | undefined): Date | undefined {
  if (!iso) return undefined;
  const match: RegExpExecArray | null = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (match === null) return undefined;

  const [, rawYear, rawMonth, rawDay] = match;
  if (rawYear === undefined || rawMonth === undefined || rawDay === undefined) {
    return undefined;
  }

  const year: number = Number(rawYear);
  const month: number = Number(rawMonth);
  const day: number = Number(rawDay);
  const date: Date = new Date(year, month - 1, day);

  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return undefined;
  }
  return date;
}