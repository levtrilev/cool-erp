// frontend/src/core/tenants/EditTenantModal.tsx
import {
  useCreateTenantTenantsPost,
  useUpdateTenantTenantsTenantIdPut,
} from "@/api/generated/tenants/tenants";
import type { TenantResponseSchema } from "@/api/generated/coolERP.schemas";
import { useDocumentSave } from "@/lib/document-form/useDocumentSave";
import {
  DocumentFormShell,
  type DocumentDialogSize,
} from "@/lib/document-form/DocumentFormShell";
import { TenantCustomFields } from "./TenantCustomFields";
import { tenantFormSchema, CREATE_DEFAULTS, type TenantFormData } from "./schemas";

/** ✅ minWidth/minHeight = 0 (гайд п.8) */
const TENANT_DIALOG_SIZE: DocumentDialogSize = {
  width: 560,
  minWidth: 0,
  minHeight: 0,
  maxWidth: "92vw",
  maxHeight: "90vh",
};

interface EditTenantModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData: TenantResponseSchema | null;
  onSaved: (id: string, name?: string) => Promise<void>;
  readOnly?: boolean;
  readOnlyReason?: string;
  copyFromTenant?: TenantResponseSchema | null;
}

export const EditTenantModal = ({
  open, onOpenChange, initialData, onSaved,
  readOnly = false, readOnlyReason, copyFromTenant = null,
}: EditTenantModalProps) => {
  const createMutation = useCreateTenantTenantsPost();
  const updateMutation = useUpdateTenantTenantsTenantIdPut();

  const docForm = useDocumentSave<
    TenantFormData,
    TenantResponseSchema,
    Parameters<typeof createMutation.mutateAsync>[0]["data"],
    Parameters<typeof updateMutation.mutateAsync>[0]["data"]
  >({
    entityLabel: "организация",
    formSchema: tenantFormSchema,
    createDefaults: CREATE_DEFAULTS,
    initialData,
    copySource: copyFromTenant,
    readOnly,
    open,
    onOpenChange,
    onSaved,
    queryKey: ["tenants"],
    formId: "tenant-form",
    createStatusEnum: {}, // у тенантов нет doc_status
    buildEditDefaults: (source, isCopy, defaults) => ({
      ...defaults,
      name: isCopy ? `${source.name} (копия)` : source.name,
      description: source.description ?? "",
      active: isCopy ? true : source.active === true,
      section_id: "",
    }),
    buildCreatePayload: (formData) => ({
      name: formData.name,
      description: formData.description || null,
      active: formData.active,
      // section_id намеренно не передаём
    }),
    buildUpdatePayload: (formData) => ({
      name: formData.name,
      description: formData.description || null,
      active: formData.active,
    }),


    callCreate: (payload) => createMutation.mutateAsync({ data: payload }),
    callUpdate: (id, payload) =>
      updateMutation.mutateAsync({ tenantId: id, data: payload }),
    getEntityId: (entity) => entity.id,
    getEntityName: (entity) => entity.name,
    getEntityVersion: () => 0,
    buildCopyTitle: (source) => `${source.name} (копия)`,
  });

  return (
    <DocumentFormShell
      docForm={docForm}
      open={open}
      dialogSize={TENANT_DIALOG_SIZE}
      titleCreate="Создать организацию"
      titleEdit={`Редактировать организацию: ${initialData?.name ?? ""}`}
      titleView="Просмотр организации (только чтение)"
      readOnlyReason={readOnlyReason}
      visibility={{
        hideDocStatus: true,
        hideTags: true,
        hideDocNumber: true,
        hideDocDate: true,
      }}
    >
      <TenantCustomFields
        control={docForm.control}
        errors={docForm.errors}
        readOnly={readOnly}
        formId={docForm.formId}
      />
    </DocumentFormShell>
  );
};