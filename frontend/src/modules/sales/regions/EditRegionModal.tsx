// frontend/src/modules/sales/regions/EditRegionModal.tsx
import { useEffect, useMemo } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Check, AlertCircle, Lock as LockIcon } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

import {
  useCreateRegionSalesRegionsPost,
  useUpdateRegionSalesRegionsRegionIdPut,
} from "@/api/generated/sales-regions/sales-regions";
import type { SalesRegionResponseSchema } from "@/api/generated/coolERP.schemas";

import { RegionCustomFields } from "./RegionCustomFields";
import {
  regionFormSchema,
  CREATE_DEFAULTS,
  type RegionFormData,
} from "./schemas";
import {
  SUPERADMIN_TENANT_ID,
  COMMON_SECTION_ID,
} from "./regions.constants";
import { format } from "date-fns";

interface EditRegionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData: SalesRegionResponseSchema | null;
  /** ✅ Единая сигнатура (гайд п.14): (id, name?) */
  onSaved: (id: string, name?: string) => Promise<void>;
  readOnly?: boolean;
  readOnlyReason?: string;
  /** ✅ Единое имя пропа (гайд п.21): copyFromEntity, не copyFromData */
  copyFromRegion?: SalesRegionResponseSchema | null;
}

export function EditRegionModal({
  open,
  onOpenChange,
  initialData,
  onSaved,
  readOnly = false,
  readOnlyReason,
  copyFromRegion = null,
}: EditRegionModalProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // ✅ Единый источник истины для префилла: копирование ИЛИ редактирование
  const isCopy: boolean = copyFromRegion !== null && initialData === null;
  const isEdit: boolean = !!initialData && !copyFromRegion;
  const sourceData = copyFromRegion ?? initialData ?? null;

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RegionFormData>({
    resolver: zodResolver(regionFormSchema),
    defaultValues: CREATE_DEFAULTS,
  });

  const createMutation = useCreateRegionSalesRegionsPost();
  const updateMutation = useUpdateRegionSalesRegionsRegionIdPut();

  useEffect(() => {
    if (!open) return;
    if (sourceData) {
      reset({
        name: isCopy ? `${sourceData.name} (копия)` : sourceData.name,
        capital: sourceData.capital || "",
        code: sourceData.code || "",
        area: sourceData.area || "",
        doc_number: isCopy ? "" : sourceData.doc_number || "",
        doc_date: isCopy
          ? ""
          : sourceData.doc_date
            ? format(new Date(sourceData.doc_date), "yyyy-MM-dd")
            : "",
      });
    } else {
      reset(CREATE_DEFAULTS);
    }
  }, [open, sourceData, isCopy, reset]);

  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) reset(CREATE_DEFAULTS);
    onOpenChange(newOpen);
  };

  const watchedValues = useWatch({ control });

  const hasBasicsChanges = useMemo(() => {
    if (!sourceData) return isEdit ? false : true;
    if (isCopy) return true; // ✅ копия — всегда «есть изменения»
    return (
      (watchedValues.name || "") !== (sourceData.name || "") ||
      (watchedValues.capital || "") !== (sourceData.capital || "") ||
      (watchedValues.code || "") !== (sourceData.code || "") ||
      (watchedValues.area || "") !== (sourceData.area || "")
    );
  }, [watchedValues, sourceData, isEdit, isCopy]);

  const hasDocumentChanges = useMemo(() => {
    if (!sourceData) return isEdit ? false : true;
    if (isCopy) return true; // ✅ копия — всегда «есть изменения»
    const sourceDocDate = sourceData.doc_date
      ? format(new Date(sourceData.doc_date), "yyyy-MM-dd")
      : "";
    return (
      (watchedValues.doc_number || "") !== (sourceData.doc_number || "") ||
      (watchedValues.doc_date || "") !== sourceDocDate
    );
  }, [watchedValues, sourceData, isEdit, isCopy]);

  const hasAnyChanges = hasBasicsChanges || hasDocumentChanges;

  const onSubmit = async (data: RegionFormData) => {
    if (readOnly) return;

    try {
      if (isEdit && initialData) {
        await updateMutation.mutateAsync({
          regionId: initialData.id,
          data: {
            name: data.name,
            capital: data.capital || null,
            code: data.code || null,
            area: data.area || null,
            doc_number: data.doc_number || null,
            doc_date: data.doc_date || null,
            version: initialData.version ?? 0,
          },
        });
        await queryClient.invalidateQueries({ queryKey: ["sales-regions"] });
        onOpenChange(false);
        reset(CREATE_DEFAULTS);
        await onSaved(initialData.id, data.name);
      } else {
        const res = await createMutation.mutateAsync({
          data: {
            name: data.name,
            capital: data.capital || null,
            code: data.code || null,
            area: data.area || null,
            tenant_id: SUPERADMIN_TENANT_ID,
            section_id: COMMON_SECTION_ID,
            doc_number: data.doc_number || null,
            doc_date: data.doc_date || null,
          },
        });
        await queryClient.invalidateQueries({ queryKey: ["sales-regions"] });
        onOpenChange(false);
        reset(CREATE_DEFAULTS);
        const newId = res.data?.id;
        if (!newId) {
          toast({
            variant: "destructive",
            title: "Ошибка сохранения",
            description: "Сервер не вернул идентификатор региона",
          });
          return;
        }
        await onSaved(newId, data.name);
      }
    } catch (error: unknown) {
      let message = "Не удалось сохранить регион";
      const err = error as {
        response?: { status?: number; data?: { detail?: string } };
      };
      const status = err?.response?.status;
      if (status === 409)
        message = "Регион изменён другим пользователем. Обновите данные.";
      else if (status === 423)
        message = "Регион редактируется другим пользователем.";
      else if (err?.response?.data?.detail)
        message = err.response.data.detail;
      toast({
        variant: "destructive",
        title: "Ошибка сохранения",
        description: message,
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto p-4 sm:p-6 w-[95vw] sm:w-[700px] sm:max-w-[700px]"
        style={{ minWidth: 0, minHeight: 0 }}
      >
        <DialogHeader>
          <DialogTitle>
            {readOnly
              ? "Просмотр региона (только чтение)"
              : isEdit
                ? `Редактировать регион ${sourceData?.name ?? ""}`
                : isCopy
                  ? `Копирование региона: ${sourceData?.name ?? ""}`
                  : "Новый регион"}
          </DialogTitle>
        </DialogHeader>

        {readOnly && (
          <Alert variant="destructive" className="flex items-center gap-3 py-2.5">
            {readOnlyReason?.includes("редактируется другим пользователем") ? (
              <LockIcon className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
              <AlertTitle className="font-semibold mb-0">
                Только чтение:
              </AlertTitle>
              <AlertDescription className="text-muted-foreground inline">
                {readOnlyReason ?? "Регион недоступен для редактирования."}
              </AlertDescription>
            </div>
          </Alert>
        )}

        <form
          onSubmit={handleSubmit(onSubmit)}
          className="space-y-4"
          id="region-form"
        >
          <div className="space-y-2">
            <label className="text-sm font-medium">Организация / Раздел</label>
            <div className="px-3 py-2 rounded-md border bg-muted/50 text-sm">
              Раздел «Общий» (кросс-организационная видимость)
            </div>
            <p className="text-xs text-muted-foreground">
              Регионы — глобальный справочник. Создаются в разделе «Общий» и
              видны всем организациям (ТЗ §4.3).
            </p>
          </div>

          <RegionCustomFields
            control={control}
            errors={errors}
            readOnly={readOnly}
            hasBasicsChanges={hasBasicsChanges}
            hasDocumentChanges={hasDocumentChanges}
          />

          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end mt-4">
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto min-w-24"
              onClick={() => handleOpenChange(false)}
            >
              {readOnly ? "Закрыть" : "Отмена"}
            </Button>
            {!readOnly && (
              <Button
                type="submit"
                form="region-form"
                className="w-full sm:w-auto"
                disabled={
                  isSubmitting ||
                  createMutation.isPending ||
                  updateMutation.isPending ||
                  (isEdit && !hasAnyChanges)
                }
              >
                {(isSubmitting ||
                  createMutation.isPending ||
                  updateMutation.isPending) && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                <Check className="mr-2 h-4 w-4" />
                {isEdit ? "Сохранить" : "Создать"}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}