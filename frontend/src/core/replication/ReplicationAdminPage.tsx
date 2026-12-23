// Страница администратора репликации (ТЗ replication_admin_ui_1.0 §6–§7).
// Карточки сводки + объединённая панель «Все подписки репликации» (иерархия
// L1→L2 со строками подписок и действиями) + таблица задач (L3) с комбинируемыми
// фильтрами. Управление подписками — суперадмин; догон из строки подписки —
// админ (свой tenant) и суперадмин (все тенанты); пауза/возобновление —
// карточка «Паузы и догон».
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChevronDown, ChevronRight, Plus, RefreshCw } from "lucide-react";
import { useGetCurrentUserAuthUserGet } from "@/api/generated/authentication/authentication";
import {
  useCatchUpReplicationCatchUpPost,
  useGetSummaryReplicationSummaryGet,
  useListSubscriptionsReplicationSubscriptionsGet,
  useListTasksReplicationTasksGet,
  useUpdateSubscriptionReplicationSubscriptionsSubIdPatch,
} from "@/api/generated/replication-admin/replication-admin";
import type {
  SubscriptionResponseSchema,
  TaskItemSchema,
} from "@/api/generated/coolERP.schemas";
import { ReplicationSummaryCards } from "./ReplicationSummaryCards";
import { ReplicationHierarchy } from "./ReplicationHierarchy";
import { TaskTable } from "./TaskTable";
import { SubscriptionModal } from "./SubscriptionModal";
import { StopModal } from "./StopModal";
import { PauseControls } from "./PauseControls";
import { DocumentViewerModal } from "./DocumentViewerModal";
import { DisableModal } from "./DisableModal";
import { invalidateReplicationQueries } from "./replicationCache";
import { extractReplicationError } from "./replicationErrors";
import { STATUS_LABELS } from "./replication.constants";

const NONE = "__none__";
// 10 строк — таблица задач умещается на экране без прокрутки
const PAGE_SIZE = 10;
// Догон и другие действия репликатора асинхронны: endpoint только публикует
// события, а задачи создаются фоновым циклом (POLL_INTERVAL=2s). Периодический
// refetch показывает их в сводке и списке без ручного обновления страницы.
const MONITORING_REFRESH_INTERVAL_MS = 5000;

export const ReplicationAdminPage = () => {
  const queryClient = useQueryClient();
  const { data: userData } = useGetCurrentUserAuthUserGet();
  const isSuperadmin = Boolean(userData?.data?.is_superadmin);

  // фильтры (комбинируемые, ТЗ §6.5/§12.4)
  const [status, setStatus] = useState<string>(NONE);
  const [aggregateType, setAggregateType] = useState<string>(NONE);
  const [incompleteOnly, setIncompleteOnly] = useState(false);
  const [periodFrom, setPeriodFrom] = useState("");
  const [periodTo, setPeriodTo] = useState("");
  const [page, setPage] = useState(1);

  // объединённая панель «Все подписки репликации»: открыта по умолчанию
  // (домены видны сразу, подписки — по клику на домен)
  const [panelOpen, setPanelOpen] = useState(true);
  // идёт догон из строки подписки: кнопки «Догнать» отключаются
  const [catchUpBusy, setCatchUpBusy] = useState(false);
  // ошибка действия строки (догон)
  const [actionError, setActionError] = useState<string | null>(null);

  // модальные окна (суперадмин)
  const [createOpen, setCreateOpen] = useState(false);
  const [stopTarget, setStopTarget] = useState<SubscriptionResponseSchema | null>(
    null,
  );
  // задача, документ которой открыт на месте (переход «задача → документ»)
  const [docTask, setDocTask] = useState<TaskItemSchema | null>(null);
  // подписка, которая выключается через диалог-пояснение (сохранить данные)
  const [disableTarget, setDisableTarget] =
    useState<SubscriptionResponseSchema | null>(null);

  const summaryParams = useMemo(
    () => ({
      period_from: periodFrom ? new Date(periodFrom).toISOString() : undefined,
      period_to: periodTo ? new Date(periodTo).toISOString() : undefined,
      incomplete_only: incompleteOnly || undefined,
    }),
    [periodFrom, periodTo, incompleteOnly],
  );

  const summaryQuery = useGetSummaryReplicationSummaryGet(summaryParams, {
    query: {
      refetchInterval: MONITORING_REFRESH_INTERVAL_MS,
    },
  });
  const summary = summaryQuery.data?.data;

  const tasksParams = useMemo(
    () => ({
      status: status === NONE ? undefined : status,
      aggregate_type: aggregateType === NONE ? undefined : aggregateType,
      incomplete_only: incompleteOnly || undefined,
      period_from: periodFrom ? new Date(periodFrom).toISOString() : undefined,
      period_to: periodTo ? new Date(periodTo).toISOString() : undefined,
      skip: (page - 1) * PAGE_SIZE,
      limit: PAGE_SIZE,
    }),
    [status, aggregateType, incompleteOnly, periodFrom, periodTo, page],
  );

  const tasksQuery = useListTasksReplicationTasksGet(tasksParams, {
    query: {
      refetchInterval: MONITORING_REFRESH_INTERVAL_MS,
    },
  });
  // Счётчики подписок зависят от состояния реплики, которое репликатор
  // обновляет асинхронно (~2 c после «Догнать»): периодический refetch
  // держит бейджи «Отставших»/«В реплике» в актуальном состоянии
  const subsQuery = useListSubscriptionsReplicationSubscriptionsGet({
    query: {
      refetchInterval: MONITORING_REFRESH_INTERVAL_MS,
    },
  });

  const patchMutation = useUpdateSubscriptionReplicationSubscriptionsSubIdPatch({
    mutation: {
      onSuccess: () => invalidateReplicationQueries(queryClient),
    },
  });

  // «Догнать» в строке подписки: tenant_id=null — суперадмин догоняет все
  // тенанты, админ — сервер принудительно берёт его tenant (ТЗ §7)
  const catchUpMutation = useCatchUpReplicationCatchUpPost({
    mutation: {
      onSuccess: () => invalidateReplicationQueries(queryClient),
      onError: (err) => setActionError(extractReplicationError(err)),
      onSettled: () => setCatchUpBusy(false),
    },
  });

  const refreshAll = () => {
    invalidateReplicationQueries(queryClient);
  };

  const subs = subsQuery.data?.data ?? [];

  const handleToggleActive = (sub: SubscriptionResponseSchema) => {
    if (sub.is_active) {
      setDisableTarget(sub);
    } else {
      patchMutation.mutate({ subId: sub.id, data: { is_active: true } });
    }
  };

  const handleCatchUp = (sub: SubscriptionResponseSchema) => {
    setActionError(null);
    setCatchUpBusy(true);
    catchUpMutation.mutate({
      data: {
        aggregate_type: sub.aggregate_type,
        target_domain: sub.target_domain,
        tenant_id: null,
      },
    });
  };

  const selectType = (agg: string) => {
    setAggregateType((prev) => (prev === agg ? NONE : agg));
    setPage(1);
  };

  const taskItems = tasksQuery.data?.data?.items ?? [];
  const taskTotal = tasksQuery.data?.data?.total ?? 0;

  return (
    <div className="container mx-auto px-4 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Репликация</h1>
          <p className="text-sm text-muted-foreground">
            Мониторинг и управление репликацией между доменами
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={refreshAll}>
            <RefreshCw className="mr-1 h-4 w-4" />
            Обновить
          </Button>
          {isSuperadmin && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-1 h-4 w-4" />
              Начать репликацию
            </Button>
          )}
        </div>
      </div>

      {/* Сводка (свёрнутый режим) */}
      <ReplicationSummaryCards summary={summary} />

      {/* Объединённая панель: иерархия по доменам + строки подписок (ТЗ §6.2) */}
      <Card>
        <CardHeader className="pb-2">
          <button
            type="button"
            className="flex w-full items-center gap-2 text-left"
            onClick={() => setPanelOpen((v) => !v)}
          >
            {panelOpen ? (
              <ChevronDown className="h-4 w-4 shrink-0" />
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0" />
            )}
            <CardTitle className="text-base">
              Все подписки репликации
            </CardTitle>
          </button>
        </CardHeader>
        {panelOpen && (
          <CardContent className="space-y-3">
            {actionError && (
              <p className="text-sm text-destructive">{actionError}</p>
            )}
            <ReplicationHierarchy
              domains={summary?.domains ?? []}
              subs={subs}
              isSuperadmin={isSuperadmin}
              onSelectType={selectType}
              selectedType={aggregateType === NONE ? null : aggregateType}
              onToggleActive={handleToggleActive}
              onStop={setStopTarget}
              onCatchUp={handleCatchUp}
              catchUpBusy={catchUpBusy}
              togglePending={patchMutation.isPending}
            />
          </CardContent>
        )}
      </Card>

      {/* Фильтры + таблица задач (L3) */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Задачи репликации</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Статус</Label>
              <Select
                value={status}
                onValueChange={(v) => {
                  setStatus(v);
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Все статусы</SelectItem>
                  {Object.entries(STATUS_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Период с</Label>
              <Input
                type="date"
                value={periodFrom}
                onChange={(e) => {
                  setPeriodFrom(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Период по</Label>
              <Input
                type="date"
                value={periodTo}
                onChange={(e) => {
                  setPeriodTo(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="flex items-center gap-2 pb-1">
              <Switch
                checked={incompleteOnly}
                onCheckedChange={(v) => {
                  setIncompleteOnly(v);
                  setPage(1);
                }}
              />
              <span className="text-sm">Только невыполненные</span>
            </div>
            {aggregateType !== NONE && (
              <Badge variant="secondary">
                Тип: {aggregateType}
                <button
                  type="button"
                  className="ml-1 font-bold"
                  onClick={() => {
                    setAggregateType(NONE);
                    setPage(1);
                  }}
                >
                  ×
                </button>
              </Badge>
            )}
          </div>

          <TaskTable
            items={taskItems}
            total={taskTotal}
            page={page}
            size={PAGE_SIZE}
            onPageChange={setPage}
            loading={tasksQuery.isLoading}
            onOpenDocument={setDocTask}
          />
        </CardContent>
      </Card>

      {/* Паузы и догон */}
      <PauseControls isSuperadmin={isSuperadmin} />

      <SubscriptionModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={refreshAll}
      />
      <StopModal
        subscription={stopTarget}
        open={stopTarget !== null}
        onClose={() => setStopTarget(null)}
        onStopped={refreshAll}
      />
      <DisableModal
        subscription={disableTarget}
        open={disableTarget !== null}
        onClose={() => setDisableTarget(null)}
      />
      <DocumentViewerModal
        task={docTask}
        onClose={() => setDocTask(null)}
      />
    </div>
  );
};
