// frontend/src/lib/document-form/useDocumentModal.ts
import { useState, useCallback } from "react";
import { useToast } from "@/components/ui/use-toast";
import { handleDocumentError } from "./handleDocumentError";


interface UseDocumentModalProps {
  entityName: string;
  acquireLockFn: (args: { id: string }) => Promise<unknown>;
  releaseLockFn: (args: { id: string }) => Promise<unknown>;
}


export function useDocumentModal<TEntity extends { id: string }>({
  entityName,
  acquireLockFn,
  releaseLockFn,
}: UseDocumentModalProps) {
  const { toast } = useToast();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<TEntity | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [readOnlyReason, setReadOnlyReason] = useState("");

  const openEdit = useCallback(async (item: TEntity) => {
    setEditingItem(item);
    try {
      await acquireLockFn({ id: item.id });
      setReadOnly(false);
      setReadOnlyReason("");
      setIsModalOpen(true);
    } catch (error: unknown) {
      handleDocumentError(error, {
        setReadOnly,
        setReadOnlyReason,
        setIsModalOpen,
        toast,
        entityName,
      });
    }
  }, [acquireLockFn, entityName, toast]);

  const openCreate = useCallback(() => {
    setEditingItem(null);
    setReadOnly(false);
    setReadOnlyReason("");
    setIsModalOpen(true);
  }, []);

  const handleModalClose = useCallback(async (open: boolean) => {
    if (!open && editingItem && !readOnly) {
      try {
        await releaseLockFn({ id: editingItem.id });
      } catch {
        // ignore — ошибка релиза блокировки не критична (закрытие модалки важнее)
      }
    }
    setIsModalOpen(open);
    if (!open) {
      setEditingItem(null);
      setReadOnly(false);
      setReadOnlyReason("");
    }
  }, [editingItem, readOnly, releaseLockFn]);

  return {
    isModalOpen,
    editingItem,
    readOnly,
    readOnlyReason,
    openEdit,
    openCreate,
    handleModalClose,
  };
}