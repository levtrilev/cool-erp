// Паузы и догон (ТЗ §4.3/§7): создание/снятие пауз, catch-up.
// Админ — свой tenant (tenant_id не передаётся); суперадмин — выбор tenant.
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Pause, Play, RefreshCw } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useCatchUpReplicationCatchUpPost,
  useCreatePauseReplicationPausesPost,
  useDeletePauseReplicationPausesPauseIdDelete,
  useListPausesReplicationPausesGet,
  useListSubscriptionsReplicationSubscriptionsGet,
} from "@/api/generated/replication-admin/replication-admin";
import { useReadTenantsTenantsGet } from "@/api/generated/tenants/tenants";
import { invalidateReplicationQueries } from "./replicationCache";
import { extractReplicationError } from "./replicationErrors";

interface Props {
  isSuperadmin: boolean;
}

const NONE = "__none__";

export const PauseControls = ({ isSuperadmin }: Props) => {
  const queryClient = useQueryClient();

  const subsQuery = useListSubscriptionsReplicationSubscriptionsGet();
  const pausesQuery = useListPausesReplicationPausesGet();
  const tenantsQuery = useReadTenantsTenantsGet({ limit: 200 });

  const [pairKey, setPairKey] = useState<string>(NONE);
  const [tenantId, setTenantId] = useState<string>(NONE);
  const [error, setError] = useState<string | null>(null);

  const activeSubs = useMemo(
    () => (subsQuery.data?.data ?? []).filter((s) => s.is_active),
    [subsQuery.data],
  );

  const selectedSub = activeSubs.find(
    (s) => `${s.aggregate_type}|${s.target_domain}` === pairKey,
  );

  // Имя тенанта по id для строк «Активные паузы» (GET /tenants доступен
  // всем: суперадмин — все организации, админ — своя)
  const tenantNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const tenant of tenantsQuery.data?.data?.items ?? []) {
      map.set(tenant.id, tenant.name);
    }
    return map;
  }, [tenantsQuery.data]);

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
  const catchUpMutation = useCatchUpReplicationCatchUpPost({
    mutation: {
      onSuccess: refresh,
      onError: (err) => setError(extractReplicationError(err)),
    },
  });

  const createPause = () => {
    if (!selectedSub) return;
    setError(null);
    pauseMutation.mutate({
      data: {
        aggregate_type: selectedSub.aggregate_type,
        target_domain: selectedSub.target_domain,
        // админ: tenant берётся из сессии сервером; суперадмин — выбранный
        tenant_id: isSuperadmin && tenantId !== NONE ? tenantId : null,
      },
    });
  };

  const catchUp = () => {
    if (!selectedSub) return;
    setError(null);
    catchUpMutation.mutate({
      data: {
        aggregate_type: selectedSub.aggregate_type,
        target_domain: selectedSub.target_domain,
        tenant_id: isSuperadmin && tenantId !== NONE ? tenantId : null,
      },
    });
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Паузы и догон</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <span className="text-xs text-muted-foreground">Пара репликации</span>
            <Select value={pairKey} onValueChange={setPairKey}>
              <SelectTrigger className="w-64">
                <SelectValue placeholder="Выберите пару" />
              </SelectTrigger>
              <SelectContent>
                {activeSubs.map((sub) => {
                  const key = `${sub.aggregate_type}|${sub.target_domain}`;
                  return (
                    <SelectItem key={sub.id} value={key}>
                      {sub.aggregate_type} → {sub.target_domain}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
          {isSuperadmin && (
            <div className="space-y-1">
              <span className="text-xs text-muted-foreground">Tenant</span>
              <Select value={tenantId} onValueChange={setTenantId}>
                <SelectTrigger className="w-56">
                  <SelectValue placeholder="Все тенанты" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Все тенанты</SelectItem>
                  {(tenantsQuery.data?.data?.items ?? []).map((tenant) => (
                    <SelectItem key={tenant.id} value={tenant.id}>
                      {tenant.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <Button
            onClick={createPause}
            disabled={!selectedSub || pauseMutation.isPending}
          >
            <Pause className="mr-1 h-4 w-4" />
            Пауза
          </Button>
          <Button
            variant="outline"
            onClick={catchUp}
            disabled={!selectedSub || catchUpMutation.isPending}
          >
            <RefreshCw className="mr-1 h-4 w-4" />
            Догнать
          </Button>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="space-y-1">
          <h4 className="text-sm font-medium">Активные паузы</h4>
          {(pausesQuery.data?.data ?? []).length === 0 && (
            <p className="text-sm text-muted-foreground">Пауз нет.</p>
          )}
          {(pausesQuery.data?.data ?? []).map((pause) => (
            <div
              key={pause.id}
              className="flex flex-wrap items-center gap-2 rounded border px-2 py-1.5 text-sm"
            >
              <Badge variant="secondary">
                {pause.aggregate_type} → {pause.target_domain}
              </Badge>
              <span className="text-muted-foreground">
                tenant: {tenantNames.get(pause.tenant_id) ?? pause.tenant_id}
              </span>
              {pause.note && (
                <span className="text-muted-foreground">({pause.note})</span>
              )}
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto"
                disabled={resumeMutation.isPending}
                onClick={() => resumeMutation.mutate({ pauseId: pause.id })}
              >
                <Play className="mr-1 h-3 w-3" />
                Возобновить
              </Button>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};
