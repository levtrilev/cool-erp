import axios from "axios";
import type {
  AxiosError,
  AxiosRequestConfig,
  AxiosResponse,
} from "axios";

export const AXIOS_INSTANCE = axios.create({
  // В Docker (через Nginx) и в локальной разработке (через Vite Proxy) 
  // используется относительный путь. Пустая строка означает, что запрос 
  // уйдет на текущий домен (localhost:5173, туннель или домен в проде),
  // а прокси (Vite или Nginx) уже перенаправит его на бэкенд (порт 8000).
  baseURL: import.meta.env.VITE_API_URL || "", 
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