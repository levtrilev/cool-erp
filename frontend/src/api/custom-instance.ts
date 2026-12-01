import axios from "axios";
import type {
  AxiosError,
  AxiosRequestConfig,
  AxiosResponse,
} from "axios";

export const AXIOS_INSTANCE = axios.create({
  // В Docker: запросы идут на /api/v1/... (относительно домена).
  // Nginx проксирует всё, что начинается с /api/, на backend:8000.
  // В локальной разработке: напрямую на бэкенд.
  baseURL: import.meta.env.VITE_API_URL 
  ? "" // В Docker: пустая строка, путь уже содержит /api/v1/
  : "http://localhost:8000", // Локально: напрямую на бэкенд
  headers: {
    "Content-Type": "application/json",
  },
  withCredentials: true,
});

/**
 * Транспортный адаптер для Orval + React Query.
 *
 * Важно:
 * - снимается только обёртка AxiosResponse;
 * - бизнес-обёртка ApiResponse<T> сохраняется;
 * - компоненты должны читать:
 *   - одиночные объекты: data?.data?.field
 *   - списки: data?.data?.items / data?.data?.total
 */
export const customInstance = async <T>(
  config: AxiosRequestConfig,
  options?: AxiosRequestConfig,
): Promise<T> => {
  const response: AxiosResponse<T> = await AXIOS_INSTANCE.request<T>({
    ...config,
    ...options,
  });

  return response.data;
};

export type ErrorType<Error> = AxiosError<Error>;