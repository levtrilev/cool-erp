// frontend/src/core/sections/schemas.ts
import { z } from "zod";

export const SECTION_TYPE_LABELS: Record<string, string> = {
  platform: "Общий (платформенный)",
  tenant_default: "Общий для организации",
  custom: "Произвольный",
};

export const SECTION_TYPE_BADGE_CLASSES: Record<string, string> = {
  platform: "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300",
  tenant_default: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
  custom: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
};

export const sectionFormSchema = z.object({
  name: z.string().min(1, "Название обязательно").max(255),
  description: z.string().optional(),
  tenant_id: z.string().optional(), // для отображения в режиме редактирования
  section_id: z.string(), // ✅ Техническое поле для DocumentBaseFormValues
});

export type SectionFormData = z.infer<typeof sectionFormSchema>;

export const CREATE_DEFAULTS: SectionFormData = {
  name: "",
  description: "",
  tenant_id: "",
  section_id: "",
};