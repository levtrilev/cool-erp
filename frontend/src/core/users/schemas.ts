// frontend/src/core/users/schemas.ts

import { z } from "zod";

// ── Профиль ────────────────────────────────────────────────────────

export const profileSchema = z.object({
  name: z.string().min(2, "Имя должно содержать минимум 2 символа"),
  email: z.string().email("Некорректный email"),
  password: z
    .string()
    .min(8, "Пароль должен содержать минимум 8 символов")
    .optional()
    .or(z.literal("")),
});

export type ProfileFormData = z.infer<typeof profileSchema>;

// ── Регистрация (публичная) ────────────────────────────────────────

export const registerSchema = z
  .object({
    tenant_name: z.string().min(2, "Название организации должно содержать минимум 2 символа"),
    name: z.string().min(2, "Имя должно содержать минимум 2 символа"),
    email: z.string().email("Некорректный email"),
    password: z.string().min(8, "Пароль должен содержать минимум 8 символов"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Пароли не совпадают",
    path: ["confirmPassword"],
  });

export type RegisterFormData = z.infer<typeof registerSchema>;

// ── Создание пользователя (админ) ──────────────────────────────────

export const createUserSchema = z.object({
  name: z.string().min(2, "Имя должно содержать минимум 2 символа"),
  email: z.string().email("Некорректный email"),
  password: z.string().min(8, "Пароль должен содержать минимум 8 символов"),
  tenant_id: z.string().min(1, "Выберите организацию").uuid("Некорректный ID организации"),
});

export type CreateUserFormData = z.infer<typeof createUserSchema>;

// ── Редактирование пользователя (админ) ────────────────────────────

/** Валидация формата тега (ТЗ §6.2.1–6.2.3). */
export const TAG_REGEX = /^[^\s:]+:[^\s:]+$/;

export const editUserSchema = z.object({
  name: z.string().min(2, "Имя должно содержать минимум 2 символа"),
  email: z.string().email("Некорректный email"),
  password: z
    .string()
    .min(8, "Пароль должен содержать минимум 8 символов")
    .optional()
    .or(z.literal("")),
  tenant_id: z.string().uuid("Выберите организацию"),
  tags: z.array(z.string()).optional(),
});

export type EditUserFormData = z.infer<typeof editUserSchema>;