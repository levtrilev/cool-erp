// frontend/src/lib/reusable/ReferenceMultiSelectChips.tsx
import { useState, useEffect, useMemo } from "react";
import { useMediaQuery } from "@/components/hooks/useMediaQuery"
import { X, Plus, Check, Search, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerFooter, DrawerClose,
} from "@/components/ui/drawer";

export interface MultiSelectItem {
  id: string;
  name: string;
  [key: string]: unknown;
}

interface ReferenceMultiSelectChipsProps<T extends MultiSelectItem> {
  fetchFn: (params: { skip: number; limit: number; search?: string }) => Promise<{ items: T[]; total: number }>;
  queryKey: string[];
  value: string[];
  onValueChange: (value: string[]) => void;
  allItems: T[];
  placeholder?: string;
  heading?: string;
  limit?: number;
  readOnly?: boolean;
  columns?: { column: string; label: string }[];
}

export function ReferenceMultiSelectChips<T extends MultiSelectItem>({
  fetchFn,
  value = [],
  onValueChange,
  allItems,
  placeholder = "Доступно",
  heading = "Выберите элементы",
  limit = 100,
  readOnly = false,
  columns,
}: ReferenceMultiSelectChipsProps<T>) {
  const isMobile = useMediaQuery("(max-width: 1023px)");
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [tempSelection, setTempSelection] = useState<string[]>([]);
  const [items, setItems] = useState<T[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Загрузка данных при открытии или изменении поиска
  useEffect(() => {
    if (!open) return;
    let isMounted = true;
    setIsLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetchFn({ skip: 0, limit, search: search || undefined });
        if (isMounted) setItems(res.items);
      } catch (e) {
        console.error(e);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }, 300);
    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [open, search, fetchFn, limit]);

  // Синхронизация временного выбора
  useEffect(() => {
    if (open) {
      setTempSelection(value);
      setSearch("");
    }
  }, [open, value]);

  const handleOpen = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    setOpen(true);
  };

  const handleToggle = (id: string) => {
    if (readOnly) return;
    if (tempSelection.includes(id)) {
      setTempSelection(tempSelection.filter((t) => t !== id));
    } else {
      setTempSelection([...tempSelection, id]);
    }
  };

  const handleDone = () => {
    onValueChange(tempSelection);
    setOpen(false);
  };

  const handleRemove = (id: string) => {
    if (readOnly) return;
    onValueChange(value.filter((v) => v !== id));
  };

  const selectedItems = useMemo(
    () => allItems.filter((t) => value.includes(t.id)),
    [allItems, value]
  );

  // Общий рендер списка
  const renderList = () => (
    <>
      {isLoading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : items.length === 0 ? (
        <p className="text-center text-muted-foreground py-8">Ничего не найдено</p>
      ) : (
        items.map((item) => {
          const isSelected = tempSelection.includes(item.id);
          return (
            <div
              key={item.id}
              className={cn(
                "flex items-start gap-3 p-3 rounded-xl border border-transparent transition-all",
                isSelected
                  ? "bg-primary/5 border-primary/20"
                  : !readOnly && "hover:bg-muted active:bg-muted/80 cursor-pointer"
              )}
              onClick={() => !readOnly && handleToggle(item.id)}
            >
              <div className="mt-0.5 shrink-0">
                {isSelected ? (
                  <div className="h-5 w-5 rounded-full bg-primary flex items-center justify-center">
                    <Check className="h-3 w-3 text-primary-foreground" />
                  </div>
                ) : (
                  <div className="h-5 w-5 rounded-full border-2 border-muted-foreground/30" />
                )}
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-medium text-sm text-foreground truncate">
                  {item.name}
                </span>
                {columns?.map((col) => (
                  <span key={col.column} className="text-xs text-muted-foreground mt-1 line-clamp-2">
                    {col.label}: {item[col.column] != null ? String(item[col.column]) : "—"}
                  </span>
                ))}
              </div>
            </div>
          );
        })
      )}
    </>
  );

  return (
    <div className="space-y-3">
      {/* Панель управления */}
      <div className="flex justify-between items-center p-3 border rounded-md bg-muted/30">
        <span className="text-sm font-medium text-muted-foreground">
          {value.length > 0
            ? `Выбрано: ${value.length}`
            : placeholder}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 px-3 bg-background"
          onClick={handleOpen}
          disabled={readOnly}
        >
          <Plus className="mr-2 h-4 w-4" />
          Добавить
        </Button>
      </div>

      {/* Чипсы выбранных */}
      <div className="flex flex-wrap gap-2 items-center">
        {selectedItems.map((t) => (
          <Badge
            key={t.id}
            variant="secondary"
            className="flex items-center gap-1 pr-1"
          >
            <span className="max-w-[150px] truncate">{t.name}</span>
            {!readOnly && (
              <button type="button" onClick={() => handleRemove(t.id)}>
                <X className="h-3 w-3 text-muted-foreground hover:text-foreground" />
              </button>
            )}
          </Badge>
        ))}
      </div>

      {/* Модальное окно для десктопа */}
      {!isMobile && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="sm:max-w-[600px] p-0 overflow-hidden flex flex-col max-h-[85vh] gap-0">
            <DialogHeader className="px-6 py-4 border-b">
              <DialogTitle>{heading}</DialogTitle>
            </DialogHeader>
            <div className="px-6 py-3 border-b shrink-0">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Поиск..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9 h-10 bg-muted/50 border-0 focus-visible:ring-1"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-2">
              {renderList()}
            </div>
            <DialogFooter className="px-6 pt-4 pb-6 border-t bg-muted/20 shrink-0">
              <div className="flex flex-col sm:flex-row justify-between items-center w-full gap-4">
                <span className="text-xs text-muted-foreground">
                  Выбрано: {tempSelection.length}
                </span>
                <div className="flex gap-3 items-center">
                  <Button
                    variant="outline"
                    className="w-24 sm:w-auto"
                    onClick={() => setOpen(false)}
                  >
                    Отмена
                  </Button>
                  <Button
                    className="w-24 sm:w-auto"
                    onClick={handleDone}
                    disabled={readOnly}
                  >
                    Добавить
                  </Button>
                </div>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Drawer для мобилки */}
      {isMobile && (
        <Drawer open={open} onOpenChange={setOpen}>
          <DrawerContent className="h-[80vh] max-h-[80vh] flex flex-col bg-background">
            <DrawerHeader className="shrink-0 border-b pb-3 px-4">
              <DrawerTitle className="text-lg font-semibold text-left">
                {heading}
              </DrawerTitle>
            </DrawerHeader>
            <div className="px-4 py-3 shrink-0">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Поиск..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9 h-10 bg-muted/50 border-0 focus-visible:ring-1"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-2 space-y-1">
              {renderList()}
            </div>
            <DrawerFooter className="shrink-0 border-t p-4 flex flex-row gap-3 bg-muted/20">
              <DrawerClose asChild>
                <Button variant="outline" className="flex-1 h-11 rounded-xl">
                  Отмена
                </Button>
              </DrawerClose>
              <Button
                onClick={handleDone}
                disabled={readOnly}
                className="flex-1 h-11 rounded-xl"
              >
                Добавить ({tempSelection.length})
              </Button>
            </DrawerFooter>
          </DrawerContent>
        </Drawer>
      )}
    </div>
  );
}