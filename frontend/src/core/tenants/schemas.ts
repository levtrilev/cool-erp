// frontend/src/core/tenants/schemas.ts
import { z } from "zod";

export const TENANT_STATUS_LABELS: Record<string, string> = {
  active: "Активна",
  inactive: "Неактивна",
};

export const tenantFormSchema = z.object({
  name: z.string().min(1, "Название обязательно").max(128),
  description: z.string().max(255).optional(),
  active: z.boolean(),
  /**
   * ✅ Техническое поле: DocumentBaseFormValues<string> требует section_id: string
   * (не optional). У тенантов раздела нет — в payload НЕ передаётся,
   * в UI не рендерится (visibility hide...).
   */
  section_id: z.string(),
});

export type TenantFormData = z.infer<typeof tenantFormSchema>;

export const CREATE_DEFAULTS: TenantFormData = {
  name: "",
  description: "",
  active: true,
  section_id: "",
};