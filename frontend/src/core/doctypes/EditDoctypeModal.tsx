// frontend/src/core/doctypes/EditDoctypeModal.tsx
import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, AlertCircle } from "lucide-react";          // ✅ AlertCircle
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Alert, AlertDescription, AlertTitle,                      // ✅ Alert-компоненты
} from "@/components/ui/alert";
import { useToast } from "@/components/ui/use-toast";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  useCreateDoctypeDoctypesPost,
  useUpdateDoctypeDoctypesDoctypeIdPut,
} from "@/api/generated/doctypes/doctypes";
import type { DoctypeResponseSchema } from "@/api/generated/coolERP.schemas";
import { DoctypesCustomFields } from "./DoctypesCustomFields";
import {
  doctypeFormSchema,
  CREATE_DEFAULTS,
  type DoctypeFormData,
} from "./schemas";

const FORM_ID = "doctype-form";

interface EditDoctypeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData: DoctypeResponseSchema | null;
  onSaved: (id: string, name?: string) => Promise<void>;
  readOnly?: boolean;
  readOnlyReason?: string;        // ✅ добавлено
  copyFromDoctype?: DoctypeResponseSchema | null;
}

export const EditDoctypeModal = ({
  open,
  onOpenChange,
  initialData,
  onSaved,
  readOnly = false,
  readOnlyReason,                  // ✅ добавлено
  copyFromDoctype = null,
}: EditDoctypeModalProps) => {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const createMutation = useCreateDoctypeDoctypesPost();
  const updateMutation = useUpdateDoctypeDoctypesDoctypeIdPut();
  const [pendingSubmit, setPendingSubmit] = useState<DoctypeFormData | null>(null);

  const isEdit = !!initialData && !copyFromDoctype;
  const isCopy = !!copyFromDoctype;
  const sourceData = copyFromDoctype ?? initialData ?? null;

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<DoctypeFormData>({
    resolver: zodResolver(doctypeFormSchema),
    defaultValues: CREATE_DEFAULTS,
  });

  const watched = useWatch({ control });

  const hasChanges = useMemo(() => {
    if (!sourceData) return true;
    const s = sourceData;
    return (
      (watched.doctype ?? "") !== (isCopy ? "" : s.doctype) ||
      (watched.doctype_name ?? "") !==
      (isCopy ? `${s.doctype_name} (копия)` : s.doctype_name) ||
      (watched.domain_id ?? "") !== s.domain_id ||
      (watched.description ?? "") !== (s.description ?? "") ||
      (watched.is_active ?? true) !== (s.is_active ?? true) ||
      JSON.stringify(watched.tenant_ids ?? []) !==
      JSON.stringify(s.tenant_ids ?? []) ||
      (watched.apply_or_tags ?? false) !== (s.apply_or_tags ?? false) ||
      (watched.apply_and_tags ?? false) !== (s.apply_and_tags ?? false) ||
      (watched.audit_read ?? false) !== (s.audit_read ?? false)
    );
  }, [watched, sourceData, isCopy]);

  useEffect(() => {
    if (!open) return;

    if (initialData) {
      reset({
        domain_id: initialData.domain_id,
        doctype: initialData.doctype,
        doctype_name: initialData.doctype_name,
        description: initialData.description ?? "",
        is_active: initialData.is_active ?? true,
        tenant_ids: initialData.tenant_ids ?? [],
        apply_or_tags: initialData.apply_or_tags ?? false,
        apply_and_tags: initialData.apply_and_tags ?? false,
        audit_read: initialData.audit_read ?? false,
      });
    } else if (copyFromDoctype) {
      reset({
        ...CREATE_DEFAULTS,
        domain_id: copyFromDoctype.domain_id,
        doctype_name: `${copyFromDoctype.doctype_name} (копия)`,
      });
    } else {
      reset(CREATE_DEFAULTS);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialData?.id, copyFromDoctype?.id, reset]);

  const handleOpenChange = (nextOpen: boolean): void => {
    if (!nextOpen) reset(CREATE_DEFAULTS);
    onOpenChange(nextOpen);
  };

  const isEnablingTags = useCallback(
    (data: DoctypeFormData): boolean => {
      const orWasOff = !(initialData?.apply_or_tags ?? false);
      const andWasOff = !(initialData?.apply_and_tags ?? false);
      return (
        (data.apply_or_tags === true && orWasOff) ||
        (data.apply_and_tags === true && andWasOff)
      );
    },
    [initialData],
  );

  const performSubmit = async (data: DoctypeFormData): Promise<void> => {
    if (readOnly) return;                       // ✅ защита
    try {
      if (isEdit && initialData) {
        await updateMutation.mutateAsync({ doctypeId: initialData.id, data });
        await queryClient.invalidateQueries({ queryKey: ["doctypes"] });
        handleOpenChange(false);
        await onSaved(initialData.id, data.doctype_name);
      } else {
        const res = await createMutation.mutateAsync({ data });
        await queryClient.invalidateQueries({ queryKey: ["doctypes"] });
        handleOpenChange(false);
        if (res.data?.id) await onSaved(res.data.id, data.doctype_name);
      }
      reset(CREATE_DEFAULTS);
    } catch (error: unknown) {
      const err = error as {
        response?: { status?: number; data?: { detail?: string } };
      };
      toast({
        variant: "destructive",
        title: "Ошибка",
        description:
          err?.response?.status === 409
            ? "Карточка изменена другим пользователем. Обновите данные."
            : err?.response?.data?.detail || "Не удалось сохранить тип документа",
      });
    }
  };

  const onSubmit = async (data: DoctypeFormData): Promise<void> => {
    if (isEnablingTags(data)) {
      setPendingSubmit(data);
      return;
    }
    await performSubmit(data);
  };

  const confirmTagEnabling = async (): Promise<void> => {
    if (!pendingSubmit) return;
    const data = pendingSubmit;
    setPendingSubmit(null);
    await performSubmit(data);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[90vh] overflow-y-auto p-4 sm:p-6 max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {isEdit
                ? `Редактировать тип документа: ${initialData?.doctype_name ?? ""}`
                : isCopy
                  ? `Копия: ${copyFromDoctype?.doctype_name ?? ""}`
                  : "Новый тип документа"}
            </DialogTitle>
          </DialogHeader>

          {/* ✅ Alert «Только чтение» (гайд п.8) */}
          {readOnly && (
            <Alert variant="destructive" className="flex items-center gap-3 py-2.5">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
                <AlertTitle className="font-semibold mb-0">Только чтение:</AlertTitle>
                <AlertDescription className="text-muted-foreground inline">
                  {readOnlyReason ?? "Тип документа недоступен для редактирования."}
                </AlertDescription>
              </div>
            </Alert>
          )}

          <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <DoctypesCustomFields
              control={control}
              errors={errors}
              readOnly={readOnly}
              formId={FORM_ID}
              initialDomainName={
                (sourceData as (DoctypeResponseSchema & { domain_name?: string }) | null)?.domain_name
              }
              isEdit={isEdit}
            />
          </form>
          <DialogFooter>
            <Button
              type="submit"
              form={FORM_ID}
              disabled={
                readOnly ||                        // ✅
                isSubmitting ||
                createMutation.isPending ||
                updateMutation.isPending ||
                (isEdit && !hasChanges)
              }
            >
              {isSubmitting || createMutation.isPending || updateMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              Сохранить
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!pendingSubmit} onOpenChange={(o) => !o && setPendingSubmit(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Включить доступ на основе тегов?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  Для типа документа{" "}
                  <strong>{pendingSubmit?.doctype_name || pendingSubmit?.doctype}</strong>{" "}
                  будут включены теги. Все существующие документы без тегов станут видимы
                  только пользователям с полным уровнем доступа.
                </p>
                <p className="text-muted-foreground">
                  Рекомендуется заранее разметить документы тегами перед включением.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmTagEnabling}
              disabled={updateMutation.isPending || createMutation.isPending}
              className="bg-amber-600 text-white hover:bg-amber-700"
            >
              {updateMutation.isPending || createMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              Включить и сохранить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};