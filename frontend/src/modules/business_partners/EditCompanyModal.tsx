// frontend/src/modules/business_partners/EditCompanyModal.tsx
import { useEffect, useMemo } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Check, AlertCircle, Lock as LockIcon } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { format, parseISO } from "date-fns";

import {
  useCreateCompanyBusinessPartnersCompaniesPost,
  useUpdateCompanyBusinessPartnersCompaniesCompanyIdPut,
} from "@/api/generated/business-partners-companies/business-partners-companies";
import { useGetCurrentUserAuthUserGet } from "@/api/generated/authentication/authentication";
import type { BpCompanyResponseSchema } from "@/api/generated/coolERP.schemas";

import { CompanyCustomFields } from "./CompanyCustomFields";
import {
  companyFormSchema,
  CREATE_DEFAULTS,
  type CompanyFormData,
} from "./schemas";
import type { CompanyResponseWithNames } from "./companies.utils";

interface EditCompanyModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData: BpCompanyResponseSchema | null;
  onSaved: (id: string, name?: string) => Promise<void>;
  readOnly?: boolean;
  readOnlyReason?: string;
  copyFromCompany?: BpCompanyResponseSchema | null;
}

export function EditCompanyModal({
  open,
  onOpenChange,
  initialData,
  onSaved,
  readOnly = false,
  readOnlyReason,
  copyFromCompany,
}: EditCompanyModalProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: userData } = useGetCurrentUserAuthUserGet();
  const currentTenantId = userData?.data?.tenant_id;
  const currentTenantName = userData?.data?.tenant_name;

  const isEdit = !!initialData && !copyFromCompany;
  const isCopy = !!copyFromCompany;
  const sourceData = copyFromCompany ?? initialData ?? null;
  const sourceWithNames = sourceData as CompanyResponseWithNames | null;

  const {
    control,
    handleSubmit,
    reset,
    register,
    formState: { errors, isSubmitting },
  } = useForm<CompanyFormData>({
    resolver: zodResolver(companyFormSchema),
    defaultValues: CREATE_DEFAULTS,
  });

  const createMutation = useCreateCompanyBusinessPartnersCompaniesPost();
  const updateMutation =
    useUpdateCompanyBusinessPartnersCompaniesCompanyIdPut();

  useEffect(() => {
    if (open) {
      if (sourceData) {
        reset({
          name: isCopy ? `${sourceData.name} (копия)` : sourceData.name,
          fullname: sourceData.fullname || "",
          inn: sourceData.inn || "",
          kpp: sourceData.kpp || "",
          region_id: sourceData.region_id || "",
          is_customer: sourceData.is_customer ?? false,
          is_supplier: sourceData.is_supplier ?? false,
          address_legal: sourceData.address_legal || "",
          address_fact: sourceData.address_fact || "",
          phone: sourceData.phone || "",
          email: sourceData.email || "",
          contact: sourceData.contact || "",
          section_id: sourceData.section_id,
          doc_number: isCopy ? "" : sourceData.doc_number || "",
          doc_date: sourceData.doc_date
            ? format(parseISO(sourceData.doc_date), "yyyy-MM-dd")
            : "",
        });
      } else {
        reset(CREATE_DEFAULTS);
      }
    }
  }, [open, sourceData, isCopy, reset]);

  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) reset(CREATE_DEFAULTS);
    onOpenChange(newOpen);
  };

  const watchedValues = useWatch({ control });

  const hasBasicsChanges = useMemo(() => {
    if (!sourceData) return isEdit ? false : true;
    return (
      (watchedValues.name || "") !== (sourceData.name || "") ||
      (watchedValues.fullname || "") !== (sourceData.fullname || "") ||
      (watchedValues.inn || "") !== (sourceData.inn || "") ||
      (watchedValues.kpp || "") !== (sourceData.kpp || "") ||
      (watchedValues.region_id || "") !== (sourceData.region_id || "") ||
      (watchedValues.is_customer ?? false) !==
      (sourceData.is_customer ?? false) ||
      (watchedValues.is_supplier ?? false) !==
      (sourceData.is_supplier ?? false)
    );
  }, [watchedValues, sourceData, isEdit]);

  const hasContactsChanges = useMemo(() => {
    if (!sourceData) return isEdit ? false : true;
    return (
      (watchedValues.address_legal || "") !==
      (sourceData.address_legal || "") ||
      (watchedValues.address_fact || "") !== (sourceData.address_fact || "") ||
      (watchedValues.phone || "") !== (sourceData.phone || "") ||
      (watchedValues.email || "") !== (sourceData.email || "") ||
      (watchedValues.contact || "") !== (sourceData.contact || "")
    );
  }, [watchedValues, sourceData, isEdit]);

  const hasDocumentChanges = useMemo(() => {
    if (!sourceData) return isEdit ? false : true;
    const initialDocDate = sourceData.doc_date
      ? format(parseISO(sourceData.doc_date), "yyyy-MM-dd")
      : "";
    return (
      (watchedValues.section_id || "") !== (sourceData.section_id || "") ||
      (watchedValues.doc_number || "") !== (sourceData.doc_number || "") ||
      (watchedValues.doc_date || "") !== initialDocDate
    );
  }, [watchedValues, sourceData, isEdit]);

  const hasAnyChanges =
    hasBasicsChanges || hasContactsChanges || hasDocumentChanges;

  // ✅ Ошибка «нет организации» в формате, который понимает useDocumentSave
  const throwNoTenantError = (): never => {
    const error = new Error("Не определена текущая организация") as Error & {
      response?: { data?: { detail?: string } };
    };
    error.response = {
      data: { detail: "Не определена текущая организация" },
    };
    throw error;
  };

  const onSubmit = async (data: CompanyFormData) => {
    if (readOnly) return;
    // ✅ проверка tenant_id через throwNoTenantError (гайд п.27.2)
    if (!currentTenantId) {
      try {
        throwNoTenantError();
      } catch (error: unknown) {
        const err = error as { response?: { data?: { detail?: string } } };
        toast({
          variant: "destructive",
          title: "Ошибка",
          description: err?.response?.data?.detail,
        });
        return;
      }
    }

    try {
      if (isEdit && initialData) {
        await updateMutation.mutateAsync({
          companyId: initialData.id,
          data: {
            name: data.name,
            fullname: data.fullname || null,
            inn: data.inn || null,
            kpp: data.kpp || null,
            region_id: data.region_id || null,
            is_customer: data.is_customer ?? false,
            is_supplier: data.is_supplier ?? false,
            address_legal: data.address_legal || null,
            address_fact: data.address_fact || null,
            phone: data.phone || null,
            email: data.email || null,
            contact: data.contact || null,
            section_id: data.section_id,
            doc_number: data.doc_number || null,
            doc_date: data.doc_date || null,
            version: initialData.version,
          },
        });
        await queryClient.invalidateQueries({
          queryKey: ["business-partners-companies"],
        });
        onOpenChange(false);
        reset(CREATE_DEFAULTS);
        await onSaved(initialData.id, data.name);
      } else {
        const res = await createMutation.mutateAsync({
          data: {
            name: data.name,
            fullname: data.fullname || null,
            inn: data.inn || null,
            kpp: data.kpp || null,
            region_id: data.region_id || null,
            is_customer: data.is_customer ?? false,
            is_supplier: data.is_supplier ?? false,
            address_legal: data.address_legal || null,
            address_fact: data.address_fact || null,
            phone: data.phone || null,
            email: data.email || null,
            contact: data.contact || null,
            tenant_id: currentTenantId,
            section_id: data.section_id,
            doc_number: data.doc_number || null,
            doc_date: data.doc_date || null,
          },
        });
        await queryClient.invalidateQueries({
          queryKey: ["business-partners-companies"],
        });
        onOpenChange(false);
        reset(CREATE_DEFAULTS);
        const newId = res.data?.id || "";
        await onSaved(newId, data.name);
      }
    } catch (error: unknown) {
      let message = "Не удалось сохранить компанию";
      const err = error as {
        response?: { status?: number; data?: { detail?: string } };
      };
      const status = err?.response?.status;
      if (status === 409)
        message = "Карточка изменена другим пользователем. Обновите данные.";
      else if (status === 423)
        message = "Карточка редактируется другим пользователем.";
      else if (err?.response?.data?.detail) message = err.response.data.detail;
      toast({
        variant: "destructive",
        title: "Ошибка сохранения",
        description: message,
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto p-2 sm:p-6 w-[98vw] sm:w-[800px] sm:max-w-[800px]">
        <DialogHeader>
          <DialogTitle>
            {readOnly
              ? "Просмотр контрагента"
              : isEdit
                ? `Редактировать контрагента: ${sourceData?.name ?? ""}`
                : isCopy
                  ? `Копирование контрагента: ${sourceData?.name ?? ""}`
                  : "Новый контрагент"}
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
                {readOnlyReason ?? "Компания недоступна для редактирования."}
              </AlertDescription>
            </div>
          </Alert>
        )}

        <form
          onSubmit={handleSubmit(onSubmit)}
          className="space-y-4"
          id="company-form"
        >
          <div className="space-y-2">
            <Label>
              Наименование <span className="text-destructive">*</span>
            </Label>
            <Input
              {...register("name")}
              placeholder="Например: ООО «Ромашка»"
              disabled={readOnly}
            />
            {errors.name && (
              <p className="text-xs text-destructive">{errors.name.message}</p>
            )}
          </div>

          <CompanyCustomFields
            control={control}
            errors={errors}
            readOnly={readOnly}
            hasBasicsChanges={hasBasicsChanges}
            hasContactsChanges={hasContactsChanges}
            hasDocumentChanges={hasDocumentChanges}
            currentTenantName={currentTenantName || undefined}
            currentTenantId={currentTenantId}
            initialRegionName={sourceWithNames?.region_name || undefined}
            initialSectionName={sourceWithNames?.section_name || undefined}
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
                form="company-form"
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