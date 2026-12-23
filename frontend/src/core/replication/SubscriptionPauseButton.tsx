// «Пауза»/«Возобновить» в строке подписки (ТЗ §5/§7): пауза привязана к
// тенанту (tenant+тип+домен-получатель). Админ ставит паузу своему тенанту
// напрямую; суперадмин — выбором тенанта рядом с кнопкой. Пауза удерживает
// задачи пары как pending: репликатор их создаёт, но не применяет.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Pause, Play } from "lucide-react";
import {
  useCreatePauseReplicationPausesPost,
  useDeletePauseReplicationPausesPauseIdDelete,
  useListPausesReplicationPausesGet,
} from "@/api/generated/replication-admin/replication-admin";
import { useReadTenantsTenantsGet } from "@/api/generated/tenants/tenants";
import type { SubscriptionResponseSchema } from "@/api/generated/coolERP.schemas";
import { invalidateReplicationQueries } from "./replicationCache";
import { extractReplicationError } from "./replicationErrors";

interface Props {
  sub: SubscriptionResponseSchema;
  isSuperadmin: boolean;
}

const NONE = "__none__";

export const SubscriptionPauseButton = ({ sub, isSuperadmin }: Props) => {
  const queryClient = useQueryClient();
  const [tenantId, setTenantId] = useState<string>(NONE);
  const [error, setError] = useState<string | null>(null);

  // Кеш общий с карточкой «Паузы и догон» (те же ключи orval) — один запрос
  const pausesQuery = useListPausesReplicationPausesGet();
  const tenantsQuery = useReadTenantsTenantsGet({ limit: 200 });

  const refresh = () => {
    invalidateReplicationQueries(queryClient);
  };

  const pauseMutation = useCreatePauseReplicationPausesPost({
    mutation: {
      onSuccess: refresh,
      onError: (err) => setError(extractReplicationError(err)),
    },
  });
  const resumeMutation = useDeletePauseReplicationPausesPauseIdDelete({
    mutation: {
      onSuccess: refresh,
      onError: (err) => setError(extractReplicationError(err)),
    },
  });

  // Пауза пары в скоупе зрителя: админ — список уже ограничен его тенантом;
  // суперадмин — только выбранный тенант
  const activePause = (pausesQuery.data?.data ?? []).find(
    (p) =>
      p.aggregate_type === sub.aggregate_type &&
      p.target_domain === sub.target_domain &&
      (!isSuperadmin || p.tenant_id === tenantId),
  );
  // Суперадмин без выбранного тенанта: пауза не имеет смысла
  const needsTenant = isSuperadmin && tenantId === NONE;

  const createPause = () => {
    setError(null);
    pauseMutation.mutate({
      data: {
        aggregate_type: sub.aggregate_type,
        target_domain: sub.target_domain,
        // админ: тенант берётся из сессии сервером; суперадмин — выбранный
        tenant_id: isSuperadmin ? tenantId : null,
      },
    });
  };

  return (
    <div className="flex items-center gap-2">
      {isSuperadmin && (
        <Select value={tenantId} onValueChange={setTenantId}>
          <SelectTrigger className="h-8 w-40 text-xs">
            <SelectValue placeholder="Tenant" />
          </SelectTrigger>
          <SelectContent>
            {(tenantsQuery.data?.data?.items ?? []).map((tenant) => (
              <SelectItem key={tenant.id} value={tenant.id}>
                {tenant.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {activePause ? (
        <Button
          variant="outline"
          size="sm"
          disabled={resumeMutation.isPending}
          onClick={() => resumeMutation.mutate({ pauseId: activePause.id })}
          title="Снять паузу — задачи пары возобновятся"
        >
          <Play className="mr-1 h-3 w-3" />
          Возобновить
        </Button>
      ) : (
        <Button
          variant="outline"
          size="sm"
          disabled={needsTenant || pauseMutation.isPending}
          onClick={createPause}
          title={
            needsTenant
              ? "Выберите тенант — пауза привязана к тенанту"
              : "Удержать задачи пары: задачи создаются и ожидают применения"
          }
        >
          <Pause className="mr-1 h-3 w-3" />
          Пауза
        </Button>
      )}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
};