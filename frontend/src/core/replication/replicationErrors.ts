// Извлечение сообщения об ошибке из ответа API репликации (403/409/422:
// detail-строка либо detail.message; иначе — JSON целиком).
export function extractReplicationError(err: unknown): string {
  const detail = (
    err as { response?: { data?: { detail?: unknown } } }
  ).response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (detail && typeof detail === "object" && "message" in detail) {
    return String((detail as { message: unknown }).message);
  }
  return JSON.stringify(detail ?? err);
}