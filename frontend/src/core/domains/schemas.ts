// frontend/src/core/domains/schemas.ts
import { z } from "zod";

export const domainFormSchema = z.object({
  // ✅ Обязательный (для совместимости с DocumentBaseFormValues), но не используется
  section_id: z.string().min(1, "Раздел обязателен"), 
  name: z.string().min(1, "Название обязательно").max(128),
  description: z.string().optional(),
  prefix: z
    .string()
    .max(16, "Префикс не длиннее 16 символов")
    .regex(/^[a-z0-9_]*$/, "Только латиница в нижнем регистре, цифры и _")
    .optional()
    .or(z.literal("")),
  is_active: z.boolean().optional(),
});

export type DomainFormData = z.infer<typeof domainFormSchema>;

export const DOMAIN_CREATE_DEFAULTS: DomainFormData = {
  section_id: "", // ⚠️ Техническое значение, в payload не уходит
  name: "",
  description: "",
  prefix: "",
  is_active: true,
};

export const DOMAIN_STATUS_OPTIONS = [
  { value: "active", label: "Активен" },
  { value: "inactive", label: "Приостановлен" },
] as const;