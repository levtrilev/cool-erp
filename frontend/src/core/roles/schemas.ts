// frontend/src/core/roles/schemas.ts
import { z } from "zod";

export const roleSchema = z.object({
  name: z.string().min(1, "Название обязательно").max(255, "Максимум 255 символов"),
  description: z.string().optional(),
  section_ids: z.array(z.string()).optional(),
});

export type RoleFormData = z.infer<typeof roleSchema>;

export const CREATE_DEFAULTS: RoleFormData = {
  name: "",
  description: "",
  section_ids: [],
};