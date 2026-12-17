// frontend/src/modules/sales/regions/schemas.ts
import { z } from "zod";

export const regionFormSchema = z.object({
  name: z.string().min(1, "Название обязательно").max(128),
  capital: z.string().max(128).optional(),
  code: z
    .string()
    .refine((val) => val === "" || val.length <= 8, {
      message: "Не более 8 символов",
    })
    .optional(),
  area: z.string().max(64).optional(),
  doc_number: z.string().max(64).optional(),
  doc_date: z.string().optional(),
});

export type RegionFormData = z.infer<typeof regionFormSchema>;

export const CREATE_DEFAULTS: RegionFormData = {
  name: "",
  capital: "",
  code: "",
  area: "",
  doc_number: "",
  doc_date: "",
};