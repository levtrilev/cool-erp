// frontend/src/lib/reusable/ColumnHeaderMenu.tsx
import { useMemo, useCallback } from "react";
import { ArrowUp, ArrowDown, ArrowUpDown, ArrowDownUp } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

// ============================================================
// ТИПЫ
// ============================================================
export type SortDirection = "asc" | "desc" | null;
export type FilterValue = string | boolean | null;

export interface ColumnState {
  sort: SortDirection;
  filter: FilterValue;
}

/**
 * ✅ Generic по union id колонок (гайд п.9–10).
 * Дефолт `string` — чтобы существующие использования без generic не сломались.
 */
export type ColumnStates<TId extends string = string> = Record<TId, ColumnState>;

/**
 * ✅ Generic по TId: `id` колонки типизирован union'ом модуля.
 * Дефолт `string` — обратная совместимость.
 */
export interface ColumnDef<TId extends string = string> {
  id: TId;
  label: string;
  type: "string" | "number" | "date" | "boolean" | "select";
  /** ✅ ReadonlyArray — совместимо с `as const` в constants.ts. */
  options?: ReadonlyArray<{ value: string; label: string }>;
}

interface ColumnHeaderMenuProps<TId extends string = string> {
  column: ColumnDef<TId>;
  /** ✅ Опционально: компонент сам защищён через safeState. */
  state?: ColumnState;
  onChange: (columnId: TId, patch: Partial<ColumnState>) => void;
}

// ============================================================
// КОМПОНЕНТ
// ============================================================
export function ColumnHeaderMenu<TId extends string = string>({
  column,
  state,
  onChange,
}: ColumnHeaderMenuProps<TId>) {
  // ✅ Защита от undefined — единственный источник истины внутри компонента
  const safeState: ColumnState = state ?? { sort: null, filter: null };
  const hasSort: boolean = safeState.sort !== null;

  // ✅ Клик по тексту — переключает сортировку (asc -> desc -> сброс)
  const toggleSort = useCallback(() => {
    if (safeState.sort === null) {
      onChange(column.id, { sort: "asc" });
    } else if (safeState.sort === "asc") {
      onChange(column.id, { sort: "desc" });
    } else {
      onChange(column.id, { sort: null });
    }
  }, [column.id, safeState.sort, onChange]);

  const clearSort = useCallback(() => {
    onChange(column.id, { sort: null });
  }, [column.id, onChange]);

  const setSortAsc = useCallback(() => {
    onChange(column.id, { sort: "asc" });
  }, [column.id, onChange]);

  const setSortDesc = useCallback(() => {
    onChange(column.id, { sort: "desc" });
  }, [column.id, onChange]);

  // Иконка для триггера меню (показывает текущее состояние)
  const sortIcon = useMemo(() => {
    if (safeState.sort === "asc") return <ArrowUp className="h-3.5 w-3.5 text-blue-600" />;
    if (safeState.sort === "desc") return <ArrowDown className="h-3.5 w-3.5 text-blue-600" />;
    return <ArrowUpDown className="h-3.5 w-3.5 opacity-50" />;
  }, [safeState.sort]);

  return (
    <div className="inline-flex items-center gap-1 group/header">
      {/* ✅ Текст заголовка (кликабельный для сортировки) с тултипом */}
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={toggleSort}
            className={`text-left text-sm font-semibold transition-colors outline-none hover:text-foreground ${hasSort ? "text-foreground" : "text-muted-foreground"
              }`}
          >
            {column.label}
          </button>
        </TooltipTrigger>
        <TooltipContent className="w-max max-w-md">
          <p>Сортировать (клик: по возрастанию → по убыванию → сброс)</p>
        </TooltipContent>
      </Tooltip>

      {/* ✅ Иконка сортировки (открывает меню) с тултипом */}
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="rounded p-0.5 hover:bg-accent focus:outline-none opacity-60 group-hover/header:opacity-100 transition-opacity"
              >
                {sortIcon}
              </button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>
            <p>Настройки сортировки</p>
          </TooltipContent>
        </Tooltip>

        <DropdownMenuContent align="start" className="w-56">
          {hasSort ? (
            <>
              <DropdownMenuItem onClick={clearSort}>
                <ArrowDownUp className="mr-2 h-4 w-4" />
                Отменить сортировку
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={safeState.sort === "asc" ? setSortDesc : setSortAsc}
              >
                {safeState.sort === "asc" ? (
                  <ArrowDown className="mr-2 h-4 w-4" />
                ) : (
                  <ArrowUp className="mr-2 h-4 w-4" />
                )}
                Изменить сортировку
              </DropdownMenuItem>
            </>
          ) : (
            <>
              <DropdownMenuItem onClick={setSortAsc}>
                <ArrowUp className="mr-2 h-4 w-4" />
                Сортировка по возрастанию
              </DropdownMenuItem>
              <DropdownMenuItem onClick={setSortDesc}>
                <ArrowDown className="mr-2 h-4 w-4" />
                Сортировка по убыванию
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}