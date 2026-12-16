// frontend/src/core/sections/EditSectionModal.tsx
import {
  useCreateSectionSectionsPost,
  useUpdateSectionSectionsSectionIdPut,
} from "@/api/generated/sections/sections";
import type { SectionResponseSchema } from "@/api/generated/coolERP.schemas";
import { useDocumentSave } from "@/lib/document-form/useDocumentSave";
import {
  DocumentFormShell,
  type DocumentDialogSize,
} from "@/lib/document-form/DocumentFormShell";
import { SectionCustomFields } from "./SectionCustomFields";
import {
  sectionFormSchema,
  CREATE_DEFAULTS,
  type SectionFormData,
} from "./schemas";

const SECTION_DIALOG_SIZE: DocumentDialogSize = {
  width: 600,
  minWidth: 0,
  minHeight: 0,
  maxWidth: "92vw",
  maxHeight: "90vh",
};

interface EditSectionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData: SectionResponseSchema | null;
  onSaved: (id: string, name?: string) => Promise<void>;
  readOnly?: boolean;
  readOnlyReason?: string;
  copyFromSection?: SectionResponseSchema | null;
}

export const EditSectionModal = ({
  open,
  onOpenChange,
  initialData,
  onSaved,
  readOnly = false,
  readOnlyReason,
  copyFromSection = null,
}: EditSectionModalProps) => {
  const createMutation = useCreateSectionSectionsPost();
  const updateMutation = useUpdateSectionSectionsSectionIdPut();

  const docForm = useDocumentSave<
    SectionFormData,
    SectionResponseSchema,
    Parameters<typeof createMutation.mutateAsync>[0]["data"],
    Parameters<typeof updateMutation.mutateAsync>[0]["data"]
  >({
    entityLabel: "раздел",
    formSchema: sectionFormSchema,
    createDefaults: CREATE_DEFAULTS,
    initialData,
    copySource: copyFromSection,
    readOnly,
    open,
    onOpenChange,
    onSaved,
    queryKey: ["sections"],
    formId: "section-form",
    createStatusEnum: {},
    buildEditDefaults: (source, isCopy, defaults) => ({
      ...defaults,
      name: isCopy ? `${source.name} (копия)` : source.name,
      description: source.description ?? "",
      tenant_id: source.tenant_id ?? "",
      section_id: "",
    }),
    buildCreatePayload: (formData) => ({
      name: formData.name,
      description: formData.description || null,
    }),
    buildUpdatePayload: (formData) => ({
      name: formData.name,
      description: formData.description || null,
    }),
    callCreate: (payload) => createMutation.mutateAsync({ data: payload }),
    callUpdate: (id, payload) =>
      updateMutation.mutateAsync({ sectionId: id, data: payload }),
    getEntityId: (entity) => entity.id,
    getEntityName: (entity) => entity.name,
    getEntityVersion: () => 0,
    buildCopyTitle: (source) => `${source.name} (копия)`,
  });

  return (
    <DocumentFormShell
      docForm={docForm}
      open={open}
      dialogSize={SECTION_DIALOG_SIZE}
      titleCreate="Новый раздел"
      titleEdit={`Редактировать раздел: ${initialData?.name ?? ""}`}
      titleView="Просмотр раздела"
      readOnlyReason={readOnlyReason}
      visibility={{
        hideDocStatus: true,
        hideTags: true,
        hideDocNumber: true,
        hideDocDate: true,
      }}
    >
      <SectionCustomFields
        control={docForm.control}
        errors={docForm.errors}
        readOnly={readOnly}
        formId={docForm.formId}
        initialData={initialData}
      />
    </DocumentFormShell>
  );
};