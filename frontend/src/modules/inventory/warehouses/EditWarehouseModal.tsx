// frontend/src/modules/inventory/warehouses/EditWarehouseModal.tsx
import {
  useCreateWarehouseInventoryWarehousesPost,
  useUpdateWarehouseInventoryWarehousesWarehouseIdPut,
} from "@/api/generated/inventory-warehouses/inventory-warehouses";
import type { InvWarehouseResponseSchema } from "@/api/generated/coolERP.schemas";
import { useDocumentSave } from "@/lib/document-form/useDocumentSave";
import {
  DocumentFormShell,
  type DocumentDialogSize,
} from "@/lib/document-form/DocumentFormShell";
import { useGetCurrentUserAuthUserGet } from "@/api/generated/authentication/authentication";
import { WarehouseCustomFields } from "./WarehouseCustomFields";
import {
  warehouseFormSchema,
  CREATE_DEFAULTS,
  type WarehouseFormData,
} from "./schemas";

const WAREHOUSE_DIALOG_SIZE: DocumentDialogSize = {
  width: 720,
  minWidth: 0,
  minHeight: 0,
  maxWidth: "92vw",
  maxHeight: "90vh",
};

interface EditWarehouseModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData: InvWarehouseResponseSchema | null;
  onSaved: (id: string, name?: string) => Promise<void>;
  readOnly?: boolean;
  readOnlyReason?: string;
  copyFromWarehouse?: InvWarehouseResponseSchema | null;
}

export const EditWarehouseModal = ({
  open,
  onOpenChange,
  initialData,
  onSaved,
  readOnly = false,
  readOnlyReason,
  copyFromWarehouse = null,
}: EditWarehouseModalProps) => {
  const createMutation = useCreateWarehouseInventoryWarehousesPost();
  const updateMutation = useUpdateWarehouseInventoryWarehousesWarehouseIdPut();
  const { data: userData } = useGetCurrentUserAuthUserGet();
  const currentTenantId = userData?.data?.tenant_id;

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

  const docForm = useDocumentSave<
    WarehouseFormData,
    InvWarehouseResponseSchema,
    Parameters<typeof createMutation.mutateAsync>[0]["data"],
    Parameters<typeof updateMutation.mutateAsync>[0]["data"]
  >({
    entityLabel: "склад",
    formSchema: warehouseFormSchema,
    createDefaults: CREATE_DEFAULTS,
    initialData,
    copySource: copyFromWarehouse,
    readOnly,
    open,
    onOpenChange,
    onSaved,
    queryKey: ["inventory-warehouses"],
    createStatusEnum: {},
    formId: "warehouse-form",
    buildEditDefaults: (source, isCopy, defaults) => ({
      ...defaults,
      name: isCopy ? `${source.name} (копия)` : source.name,
      description: source.description ?? "",
      section_id: source.section_id,
      doc_status: source.doc_status ?? "",
      doc_number: isCopy ? undefined : (source.doc_number ?? undefined),
      doc_date: isCopy ? undefined : (source.doc_date ?? undefined),
    }),
    buildCreatePayload: (formData) => ({
      name: formData.name,
      description: formData.description || null,
      tenant_id: currentTenantId || "",
      section_id: formData.section_id,
      doc_status: formData.doc_status || null,
      doc_number: formData.doc_number || null,
      doc_date: formData.doc_date || null,
    }),
    buildUpdatePayload: (formData, source) => ({
      name: formData.name,
      description: formData.description || null,
      section_id: formData.section_id,
      doc_status: formData.doc_status || null,
      doc_number: formData.doc_number || null,
      doc_date: formData.doc_date || null,
      version: source.version ?? 0,
    }),
    callCreate: async (payload) => {
      if (!currentTenantId) throwNoTenantError();
      return createMutation.mutateAsync({ data: payload });
    },
    callUpdate: async (id, payload) => {
      if (!currentTenantId) throwNoTenantError();
      return updateMutation.mutateAsync({ warehouseId: id, data: payload });
    },
    getEntityId: (entity) => entity.id,
    getEntityName: (entity) => entity.name,
    getEntityVersion: (entity) => entity.version,
    buildCopyTitle: (source) => `${source.name} (копия)`,
  });

  return (
    <DocumentFormShell
      docForm={docForm}
      open={open}
      dialogSize={WAREHOUSE_DIALOG_SIZE}
      titleCreate="Новый склад"
      titleEdit="Редактировать склад"
      titleView="Просмотр склада (только чтение)"
      readOnlyReason={readOnlyReason}
      version={initialData?.version}
      isEditingLocked={initialData?.is_editing_locked}
      sectionName={initialData?.section_name ?? undefined}
      visibility={{
        hideDocStatus: true,
        hideTags: true,
      }}
    >
      <WarehouseCustomFields
        control={docForm.control}
        errors={docForm.errors}
        readOnly={readOnly}
      />
    </DocumentFormShell>
  );
};