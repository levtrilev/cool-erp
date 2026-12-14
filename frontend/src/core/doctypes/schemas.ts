// frontend/src/core/doctypes/schemas.ts
import { z } from "zod";

/** ✅ Zod-схема формы типа документа. */
export const doctypeFormSchema = z.object({
  domain_id: z.string().uuid("Выберите домен"),
  doctype: z.string().min(2, "Минимум 2 символа").max(64),
  doctype_name: z.string().min(2, "Минимум 2 символа").max(255),
  description: z.string().max(4096).optional(),
  is_active: z.boolean().optional(),
  tenant_ids: z.array(z.string().uuid()).optional(),
  apply_or_tags: z.boolean().optional(),
  apply_and_tags: z.boolean().optional(),
  audit_read: z.boolean().optional(),
});

export type DoctypeFormData = z.infer<typeof doctypeFormSchema>;

export const CREATE_DEFAULTS: DoctypeFormData = {
  domain_id: "",
  doctype: "",
  doctype_name: "",
  description: "",
  is_active: true,
  tenant_ids: [],
  apply_or_tags: false,
  apply_and_tags: false,
  audit_read: false,
};