// frontend/src/lib/document-form/handleDocumentError.ts

interface DocumentErrorHandlers {
  setReadOnly: (val: boolean) => void;
  setReadOnlyReason: (reason: string) => void;
  setIsModalOpen: (val: boolean) => void;
  toast: (props: {
    variant?: "default" | "destructive";
    title: string;
    description?: string;
  }) => void;
  /** Название сущности (например, "Заметка", "Склад") */
  entityName?: string; 
}

export function handleDocumentError(
  error: unknown,
  handlers: DocumentErrorHandlers
): void {
  const err = error as { response?: { status?: number; data?: { detail?: string } } };
  const status = err?.response?.status;
  const entity = handlers.entityName || "Документ";

  // 1. Нет прав на редактирование
  if (status === 403) {
    handlers.setReadOnly(true);
    handlers.setReadOnlyReason(
      "У вас нет прав на изменение этого документа. Доступен только просмотр.",
    );
    handlers.setIsModalOpen(true);
  } 
  // 2. Заблокирован другим пользователем
  else if (status === 423) {
    handlers.setReadOnly(true);
    handlers.setReadOnlyReason(
      `${entity} редактируется другим пользователем. Открыт в режиме только для чтения.`,
    );
    handlers.setIsModalOpen(true);
    handlers.toast({
      variant: "destructive",
      title: `${entity} занят`,
      description: `${entity} редактируется другим пользователем.`,
    });
  } 
  // 3. Конфликт версий (кто-то сохранил раньше вас)
  else if (status === 409) {
    handlers.toast({
      variant: "destructive",
      title: "Конфликт версий",
      description: `Этот ${entity.toLowerCase()} был изменён другим пользователем. Обновите страницу.`,
    });
  } 
  // 4. Любая другая ошибка (сеть, 500 и т.д.)
  else {
    handlers.toast({
      variant: "destructive",
      title: "Ошибка",
      description: err?.response?.data?.detail || `Не удалось выполнить действие с ${entity.toLowerCase()}.`,
    });
  }
}