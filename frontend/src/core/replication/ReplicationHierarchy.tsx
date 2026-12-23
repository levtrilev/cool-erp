// Иерархия L1 (домен-мастер) → L2 (тип документа) → строки подписок.
// Объединённая панель «Все подписки репликации» (ТЗ §6.2/§7): статусы задач
// по доменам и типам + управление подписками прямо в иерархии. Клик по типу
// накладывает фильтр на список задач ниже.
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChevronRight, ChevronDown, RefreshCw } from "lucide-react";
import type {
  DomainSummarySchema,
  SubscriptionResponseSchema,
} from "@/api/generated/coolERP.schemas";
import { statusLabel } from "./replication.constants";
import { SubscriptionPauseButton } from "./SubscriptionPauseButton";

interface Props {
  domains: DomainSummarySchema[];
  // Полные подписки (GET /replication/subscriptions): счётчики «Отставших» /
  // «В реплике» и кнопки действий берутся из этого списка
  subs: SubscriptionResponseSchema[];
  isSuperadmin: boolean;
  onSelectType: (aggregateType: string) => void;
  selectedType: string | null;
  onToggleActive: (sub: SubscriptionResponseSchema) => void;
  onStop: (sub: SubscriptionResponseSchema) => void;
  onCatchUp: (sub: SubscriptionResponseSchema) => void;
  catchUpBusy: boolean;
  togglePending: boolean;
}

export const ReplicationHierarchy = ({
  domains,
  subs,
  isSuperadmin,
  onSelectType,
  selectedType,
  onToggleActive,
  onStop,
  onCatchUp,
  catchUpBusy,
  togglePending,
}: Props) => {
  const [openDomains, setOpenDomains] = useState<Set<string>>(new Set());

  // Подписки, сгруппированные по типу документа: строки подписок под типом
  // строятся из этого списка (порядок — детерминированный, из backend)
  const subsByType = useMemo(() => {
    const map = new Map<string, SubscriptionResponseSchema[]>();
    for (const sub of subs) {
      const list = map.get(sub.aggregate_type);
      if (list) list.push(sub);
      else map.set(sub.aggregate_type, [sub]);
    }
    return map;
  }, [subs]);

  const toggle = (domain: string) => {
    setOpenDomains((prev) => {
      const next = new Set(prev);
      if (next.has(domain)) next.delete(domain);
      else next.add(domain);
      return next;
    });
  };

  if (domains.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Нет задач и подписок репликации.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {domains.map((domain) => {
        const open = openDomains.has(domain.domain);
        return (
          <div key={domain.domain} className="rounded-md border">
            <button
              type="button"
              onClick={() => toggle(domain.domain)}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium hover:bg-muted/50"
            >
              {open ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
              <span className="flex-1">{domain.domain}</span>
              <span className="text-muted-foreground">
                всего: {domain.counts.total ?? 0} · выполнено:{" "}
                {domain.counts.completed ?? 0} · зависло:{" "}
                <span className="text-red-700">{domain.counts.stuck ?? 0}</span>
              </span>
            </button>
            {open && (
              <div className="border-t px-3 py-2">
                {(domain.types ?? []).map((type) => (
                  <div key={type.aggregate_type} className="py-1">
                    <div
                      className={`flex flex-wrap items-center gap-2 rounded px-2 py-1.5 text-sm ${
                        selectedType === type.aggregate_type
                          ? "bg-muted"
                          : "hover:bg-muted/30"
                      }`}
                    >
                      <Button
                        variant="link"
                        className="h-auto p-0 font-medium"
                        onClick={() => onSelectType(type.aggregate_type)}
                      >
                        {type.doctype_name ?? type.aggregate_type}
                      </Button>
                      <Badge variant="secondary">
                        {statusLabel("completed")}: {type.counts.completed ?? 0}
                      </Badge>
                      <Badge variant="secondary">
                        {statusLabel("pending")}: {type.counts.pending ?? 0}
                      </Badge>
                      <Badge variant="secondary">
                        {statusLabel("failed")}: {type.counts.failed ?? 0}
                      </Badge>
                      {(type.counts.stuck ?? 0) > 0 && (
                        <Badge className="bg-red-100 text-red-800 hover:bg-red-100">
                          зависло: {type.counts.stuck}
                        </Badge>
                      )}
                    </div>
                    {(subsByType.get(type.aggregate_type) ?? []).map((sub) => (
                      <div
                        key={sub.id}
                        className="ml-4 mt-1 flex flex-wrap items-center gap-2 rounded border-l-2 px-3 py-1.5 text-sm"
                      >
                        <span className="font-medium">
                          {sub.source_domain} → {sub.target_domain}
                        </span>
                        <span className="text-muted-foreground">
                          {sub.aggregate_type} · {sub.target_table}
                        </span>
                        {!sub.handler_registered && (
                          <Badge className="bg-orange-100 text-orange-800 hover:bg-orange-100">
                            нет обработчика
                          </Badge>
                        )}
                        <Badge variant={sub.is_active ? "default" : "outline"}>
                          {sub.is_active ? "активна" : "выключена"}
                        </Badge>
                        {sub.lagging_count != null && (
                          <Badge
                            variant="outline"
                            className={
                              sub.lagging_count > 0
                                ? "bg-amber-100 text-amber-800 hover:bg-amber-100"
                                : undefined
                            }
                            title="Столько записей мастера можно догнать кнопкой «Догнать»"
                          >
                            Отставших: {sub.lagging_count}
                          </Badge>
                        )}
                        {sub.replica_count != null && (
                          <Badge
                            variant="secondary"
                            title="Активных строк в реплике"
                          >
                            В реплике: {sub.replica_count}
                          </Badge>
                        )}
                        <div className="ml-auto flex flex-wrap gap-2">
                          {isSuperadmin && (
                            <>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={togglePending}
                                onClick={() => onToggleActive(sub)}
                              >
                                {sub.is_active
                                  ? "Выключить(сохранить данные)"
                                  : "Включить"}
                              </Button>
                              {sub.is_active && (
                                <Button
                                  variant="destructive"
                                  size="sm"
                                  onClick={() => onStop(sub)}
                                >
                                  Выключить(удалить данные)
                                </Button>
                              )}
                            </>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={catchUpBusy || !sub.is_active}
                            onClick={() => onCatchUp(sub)}
                            title={
                              sub.is_active
                                ? "Догнать отсутствующие/устаревшие записи мастера"
                                : "Сначала включите подписку — догон создаёт задачи только для включённых подписок"
                            }
                          >
                            <RefreshCw className="mr-1 h-3 w-3" />
                            Догнать
                          </Button>
                          {sub.is_active && (
                            <SubscriptionPauseButton
                              sub={sub}
                              isSuperadmin={isSuperadmin}
                            />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};