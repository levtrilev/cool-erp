// frontend/src/modules/business_partners/companies/schemas.ts
import { z } from "zod";

export const COMPANY_STATUS_OPTIONS = [
  { value: "customer", label: "Клиенты" },
  { value: "supplier", label: "Поставщики" },
] as const;

export const companyFormSchema = z.object({
  name: z.string().min(1, "Наименование обязательно"),
  fullname: z.string().optional(),
  inn: z
    .string()
    .refine((val) => val === "" || /^\d{10}$/.test(val), {
      message: "ИНН юридического лица — 10 цифр",
    })
    .optional(),
  kpp: z
    .string()
    .refine((val) => val === "" || /^\d{9}$/.test(val), {
      message: "КПП — 9 цифр",
    })
    .optional(),
  region_id: z.string().optional(),
  is_customer: z.boolean().optional(),
  is_supplier: z.boolean().optional(),
  address_legal: z.string().optional(),
  address_fact: z.string().optional(),
  phone: z.string().optional(),
  email: z
    .string()
    .refine((val) => val === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), {
      message: "Некорректный email",
    })
    .optional(),
  contact: z.string().optional(),
  section_id: z.string().min(1, "Выберите раздел"),
  doc_number: z.string().max(64, "Не более 64 символов").optional(),
  doc_date: z.string().optional(),
});

export type CompanyFormData = z.infer<typeof companyFormSchema>;

export const CREATE_DEFAULTS: CompanyFormData = {
  name: "",
  fullname: "",
  inn: "",
  kpp: "",
  region_id: "",
  is_customer: false,
  is_supplier: false,
  address_legal: "",
  address_fact: "",
  phone: "",
  email: "",
  contact: "",
  section_id: "",
  doc_number: "",
  doc_date: "",
};