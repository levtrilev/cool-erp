import { z } from "zod";

export const warehouseFormSchema = z.object({
  name: z.string().min(1, "Название обязательно").max(255),
  description: z.string().optional(),
  section_id: z.string().min(1, "Раздел обязателен"),
  doc_status: z.string(),
  doc_number: z.string().max(64).optional(),
  doc_date: z.string().optional(),
});

export type WarehouseFormData = z.infer<typeof warehouseFormSchema>;

export const CREATE_DEFAULTS: WarehouseFormData = {
  name: "",
  description: "",
  section_id: "",
  doc_status: "", 
  doc_number: "",
  doc_date: "",
};