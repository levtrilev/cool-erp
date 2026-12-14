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

export type ColumnStates = Record<string, ColumnState>;

export interface ColumnDef {
  id: string;
  label: string;
  type: "string" | "number" | "date" | "boolean" | "select";
  options?: Array<{ value: string; label: string }>;
}

interface ColumnHeaderMenuProps {
  column: ColumnDef;
  state: ColumnState;
  onChange: (columnId: string, patch: Partial<ColumnState>) => void;
}

// ============================================================
// КОМПОНЕНТ
// ============================================================
export const ColumnHeaderMenu = ({
  column,
  state,
  onChange,
}: ColumnHeaderMenuProps) => {

  // ✅ Защита от undefined
  const safeState = state ?? { sort: null, filter: null };
  const hasSort = state.sort !== null;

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
    if (state.sort === "asc") return <ArrowUp className="h-3.5 w-3.5 text-blue-600" />;
    if (state.sort === "desc") return <ArrowDown className="h-3.5 w-3.5 text-blue-600" />;
    return <ArrowUpDown className="h-3.5 w-3.5 opacity-50" />;
  }, [state.sort]);

  return (
    <div className="inline-flex items-center gap-1 group/header">
      {/* ✅ Текст заголовка (кликабельный для сортировки) с красивым тултипом */}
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

      {/* ✅ Иконка сортировки (открывает меню) с красивым тултипом */}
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
                onClick={state.sort === "asc" ? setSortDesc : setSortAsc}
              >
                {state.sort === "asc" ? (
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
};