// frontend/src/lib/ui-preferences/useTableFilters.ts
import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { isDateRange, type DateRange } from "@/lib/reusable/DateRange";
import type {
  ColumnState,
  ColumnStates,
} from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";

/**
 * Состояние глобальных фильтров, которые находятся в шапке документа.
 * Каждое поле соответствует конкретному фильтру.
 */
export interface HeaderFiltersState {
  // ── Базовые фильтры (используются в нескольких модулях) ──
  authorId?: string; // Фильтр по автору (Заметки, Товары)
  sectionId?: string; // Фильтр по разделу (Заметки, Товары, Типы номенклатуры)
  status?: string; // Фильтр по статусу (Заметки, Товары)
  itemTypeId?: string; // Фильтр по типу номенклатуры (Товары)
  dateRange?: DateRange; // Фильтр по диапазону дат (обновление / документ)

  // ── Специфичные фильтры для модуля «Контрагенты» ──
  regionId?: string; // Фильтр по региону
  phone?: string; // Фильтр по телефону
  inn?: string; // Фильтр по ИНН

  // ── Специфичные фильтры для модуля «Типы номенклатуры» ──
  itemClass?: string; // Фильтр по классу номенклатуры (Товар, Услуга и т.д.)

  // ── Специфичные фильтры для модуля «Заказы продаж» ──
  customerId?: string; // Фильтр по заказчику
  supplierId?: string; // Фильтр по поставщику
  managerId?: string; // Фильтр по менеджеру
  docStatus?: string; // ✅ Фильтр по статусу документа (Черновик, Утвержден и т.д.)
  deliveryDateRange?: DateRange; // ✅ Фильтр по диапазону дат исполнения заказа

  // ── Специфичные фильтры для модуля «Пользователи» ──
  tenantId?: string; // ✅ Фильтр по организации (доступен только суперадмину)
  roleFilter?: string; // ✅ Фильтр по роли (superadmin | admin | user)

  // ── Специфичные фильтры для модуля «Организации» ──
  isActive?: string; // ✅ Фильтр по статусу (active | inactive)

  // ── Специфичные фильтры для модуля «Разделы» ──
  sectionType?: string; // ✅ Тип раздела (platform | tenant_default | custom)
  organizationId?: string; // ✅ Организация (tenant_id)

  // ── Специфичные фильтры для модуля «Типы документов» ──
  domainId?: string; // ✅ Фильтр по домену (UUID)
}

/**
 * ✅ Generic по TId: columnStates/defaultColumnStates/onColumnStatesChange
 * типизированы тем же union id, что и колонки таблицы.
 *
 * REL-7: headerFilters хранятся на сервере (в viewState → useTablePreferences),
 * а не в localStorage. Хук только принимает их и сообщает об изменениях.
 */
interface UseTableFiltersProps<TId extends string = string> {
  columnStates: ColumnStates<TId>;
  defaultColumnStates: ColumnStates<TId>;
  search: string;
  onSearchChange: (search: string) => void;
  onColumnStatesChange: (states: ColumnStates<TId>) => void;
  headerFilters: HeaderFiltersState;
  onHeaderFiltersChange: (filters: HeaderFiltersState) => void;
  onPageReset: () => void;
  // ✅ Коллбэк для полного сброса (включая pageSize)
  onResetAll?: () => void;
}

export function useTableFilters<TId extends string = string>({
  columnStates,
  defaultColumnStates,
  search,
  onSearchChange,
  onColumnStatesChange,
  headerFilters,
  onHeaderFiltersChange,
  onPageReset,
  onResetAll,
}: UseTableFiltersProps<TId>) {
  // ── 1. Локальный стейт для строки поиска (с дебаунсом) ──
  const [searchInput, setSearchInput] = useState<string>("");
  const searchInputInitializedRef = useRef<boolean>(false);
  const prevSearchInputRef = useRef<string | null>(null);

  // ── 2. Инициализация строки поиска (один раз при первом рендере) ──
  useEffect(() => {
    if (searchInputInitializedRef.current) return;
    searchInputInitializedRef.current = true;
    setSearchInput(search);
    prevSearchInputRef.current = search;
  }, [search]);

  // ── 3. Дебаунс поиска (300 мс) ──
  useEffect(() => {
    if (!searchInputInitializedRef.current) return;
    if (prevSearchInputRef.current === searchInput) return;
    prevSearchInputRef.current = searchInput;

    const timer = setTimeout(() => {
      onSearchChange(searchInput);
      onPageReset();
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, onSearchChange, onPageReset]);

  // ── 4. Обновление конкретного фильтра ──
  // Принимает ключ (например, "customerId") и значение.
  const setFilter = useCallback(
    <K extends keyof HeaderFiltersState>(
      key: K,
      value: HeaderFiltersState[K],
    ) => {
      onHeaderFiltersChange({ ...headerFilters, [key]: value });
      onPageReset(); // При смене фильтра всегда возвращаемся на 1-ю страницу
    },
    [headerFilters, onHeaderFiltersChange, onPageReset],
  );

  // ── 5. Сброс всех фильтров ──
  // Возвращает колонки к дефолту, очищает фильтры и поиск.
  const resetAllFilters = useCallback(() => {
    onColumnStatesChange(defaultColumnStates);
    onHeaderFiltersChange({});
    setSearchInput("");
    prevSearchInputRef.current = "";

    if (onResetAll) {
      onResetAll();
    } else {
      onPageReset();
    }
  }, [
    defaultColumnStates,
    onColumnStatesChange,
    onHeaderFiltersChange,
    onPageReset,
    onResetAll,
  ]);

  // ── 6. Подсчет активных фильтров в шапке ──
  const activeHeaderFiltersCount = useMemo(() => {
    return Object.values(headerFilters).filter((v) => {
      if (v === undefined || v === null || v === "") return false;
      if (isDateRange(v)) return Boolean(v.from);
      return true;
    }).length;
  }, [headerFilters]);

  // ── 7. Проверка активных фильтров в колонках (сортировка/фильтр) ──
  const hasActiveColumnFilters = useMemo(() => {
    return (Object.values(columnStates) as ColumnState[]).some((s) => {
      return s.filter !== null && String(s.filter) !== "";
    });
  }, [columnStates]);

  // ── 8. Общий счетчик активных фильтров ──
  const totalActiveFilters =
    activeHeaderFiltersCount +
    (hasActiveColumnFilters ? 1 : 0) +
    (searchInput.length > 0 ? 1 : 0);

  return {
    searchInput,
    setSearchInput,
    headerFilters,
    setFilter,
    resetAllFilters,
    totalActiveFilters,
  };
}