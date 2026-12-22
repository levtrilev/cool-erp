// frontend/src/core/replication/replicationCache.ts
// Инвалидация запросов репликации. Ключи запросов orval — URL-пути:
// ["/replication/subscriptions"], ["/replication/tasks", params],
// ["/replication/summary", params], ["/replication/pauses", params] и т.д.
// Префикс ["/replication"] НЕ совпадает с ними поэлементно (React Query
// сравнивает ключи по элементам), поэтому инвалидируем predicate'ом по
// префиксу "/replication/" — покрывает все текущие и будущие ключи
// репликации и не задевает чужие (напр. /auth/user).
import type { QueryClient } from "@tanstack/react-query";

export const invalidateReplicationQueries = (
  queryClient: QueryClient,
): Promise<void> =>
  queryClient.invalidateQueries({
    predicate: (query) =>
      typeof query.queryKey[0] === "string" &&
      query.queryKey[0].startsWith("/replication/"),
  });