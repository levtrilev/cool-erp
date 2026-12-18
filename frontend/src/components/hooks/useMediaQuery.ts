// frontend/src/components/hooks/useMediaQuery.ts
import { useCallback, useSyncExternalStore } from "react";

/**
 * ✅ Локальный useMediaQuery — без внешней зависимости (LT-принцип).
 * Возвращает true, если media-query совпадает с текущим вьюпортом.
 * SSR-безопасно: на сервере возвращает false до монтирования.
 *
 * Реализация через useSyncExternalStore — идиоматично для подписки
 * на внешний источник (matchMedia). Без useEffect и без setState,
 * поэтому не срабатывает react-hooks/set-state-in-effect.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const mediaQuery = window.matchMedia(query);
      mediaQuery.addEventListener("change", onStoreChange);
      return () => mediaQuery.removeEventListener("change", onStoreChange);
    },
    [query],
  );

  const getSnapshot = useCallback(
    () => window.matchMedia(query).matches,
    [query],
  );

  const getServerSnapshot = (): boolean => false;

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}