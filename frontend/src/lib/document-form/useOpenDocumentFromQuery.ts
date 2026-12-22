// frontend/src/lib/document-form/useOpenDocumentFromQuery.ts
// Открытие документа из URL: ?id=<uuid> (например, ссылка «Открыть» на
// странице /replication). Загружает документ по id и открывает карточку
// через openEdit страницы — тот же путь, что и клик по строке списка
// (захват блокировки / режим только чтения). После обработки параметр id
// удаляется из URL, чтобы перезагрузка страницы не открывала карточку заново.
import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { useToast } from "@/components/ui/use-toast";

interface UseOpenDocumentFromQueryProps<TEntity> {
  /** Загрузка документа по id (обёртка над orval GET-функцией). null — не найден. */
  fetchById: (id: string) => Promise<TEntity | null>;
  /** Открытие карточки документа (openEdit страницы: блокировка / только чтение). */
  openEdit: (item: TEntity) => void | Promise<void>;
  /** Имя URL-параметра. По умолчанию "id". */
  paramName?: string;
}

export function useOpenDocumentFromQuery<TEntity>({
  fetchById,
  openEdit,
  paramName = "id",
}: UseOpenDocumentFromQueryProps<TEntity>): void {
  const [searchParams, setSearchParams] = useSearchParams();
  const { toast } = useToast();

  // Колбэки хранятся в ref: страницы передают инлайн-функции, поэтому
  // основной эффект не должен зависеть от их идентичности. Обновление —
  // в отдельном эффекте без зависимостей (выполняется после каждого рендера).
  const callbacksRef = useRef({ fetchById, openEdit });
  useEffect(() => {
    callbacksRef.current = { fetchById, openEdit };
  });

  const id = searchParams.get(paramName);

  useEffect(() => {
    if (!id) return;

    let cancelled = false;

    const showError = () => {
      if (cancelled) return;
      toast({
        variant: "destructive",
        title: "Документ не найден",
        description: "Документ не существует или недоступен вам.",
      });
    };

    callbacksRef.current
      .fetchById(id)
      .then((item) => {
        if (cancelled) return;
        if (item) {
          void callbacksRef.current.openEdit(item);
        } else {
          showError();
        }
      })
      .catch(showError)
      .finally(() => {
        if (cancelled) return;
        // Удаляем параметр, чтобы перезагрузка страницы не открывала карточку.
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.delete(paramName);
            return next;
          },
          { replace: true },
        );
      });

    return () => {
      cancelled = true;
    };
  }, [id, paramName, setSearchParams, toast]);
}