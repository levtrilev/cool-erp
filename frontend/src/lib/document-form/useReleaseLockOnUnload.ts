// frontend/src/lib/document-form/useReleaseLockOnUnload.ts
import { useEffect } from "react";

interface UseReleaseLockOnUnloadProps {
  /** Открыта ли в данный момент модалка редактирования */
  isOpen: boolean;
  /** ID документа, который редактируется (null, если создание) */
  docId: string | null | undefined;
  /** В режиме чтения мы не держим блокировку, поэтому не нужно её снимать */
  readOnly: boolean;
  /** Базовый URL для снятия блокировки (например, `/api/v1/sales/goods`) */
  apiBaseUrl: string;
}

/**
 * Хук для принудительного снятия пессимистической блокировки
 * при перезагрузке страницы (F5) или закрытии вкладки браузера.
 *
 * Использует fetch с keepalive: true, чтобы запрос гарантированно
 * ушел на сервер до того, как браузер уничтожит контекст страницы.
 */
export function useReleaseLockOnUnload({
  isOpen,
  docId,
  readOnly,
  apiBaseUrl,
}: UseReleaseLockOnUnloadProps) {
  useEffect(() => {
    const handleBeforeUnload = () => {
      // Если модалка открыта, есть ID и мы не в режиме чтения — снимаем блокировку
      if (isOpen && docId && !readOnly) {
        const baseUrl = apiBaseUrl.replace(/\/$/, "");
        
        fetch(`${baseUrl}/${docId}/lock`, {
          method: "DELETE",
          keepalive: true,
          // Если у тебя авторизация через заголовки (не Cookie), 
          // нужно добавить токен:
          // headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        }).catch(() => {
          // Игнорируем ошибки — пользователь всё равно уходит со страницы
        });
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isOpen, docId, readOnly, apiBaseUrl]);
}