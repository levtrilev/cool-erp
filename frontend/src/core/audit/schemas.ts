/** Элемент лога входа. */
export interface AuditAccessItem {
  id: string;
  user_email: string | null;
  action: "login" | "logout" | "access_denied" | string;
  status: "success" | "fail" | string;
  ip_address: string | null;
  created_at: string;
}

/** Элемент лога изменений данных. */
export interface AuditDataItem {
  id: string;
  user_email: string | null;
  entity_type: string;
  entity_id: string;
  entity_name: string | null;
  action: "create" | "update" | "delete" | string;
  changes: Record<string, { old: unknown; new: unknown }> | null;
  created_at: string;
}

/** Фильтры логов входа. */
export interface AuditAccessFilters {
  userEmail?: string;
  action?: string;
  status?: string;
  dateRange?: { from?: Date; to?: Date };
}

/** Фильтры логов изменений. */
export interface AuditDataFilters {
  userEmail?: string;
  entityType?: string;
  entityId?: string;
  action?: string;
  dateRange?: { from?: Date; to?: Date };
}

/** Query-параметры для `useListAccessAudit`. */
export interface AuditAccessQueryFilters {
  skip?: number;
  limit?: number;
  user_email?: string;
  action?: string;
  status?: string;
  start_date?: string;
  end_date?: string;
}

/** Query-параметры для `useListDataAudit`. */
export interface AuditDataQueryFilters {
  skip?: number;
  limit?: number;
  entity_type?: string;
  action?: string;
  user_email?: string;
  start_date?: string;
  end_date?: string;
  entity_id?: string;
  entity_name?: string;
}

/** Дефолты пагинации. */
export const AUDIT_PAGE_SIZE_DEFAULT = 20;