// Модальное окно «Начать репликацию» (ТЗ §4.1–§4.2, POST /subscriptions).
// Все значения выбираются из серверного списка доступных пар: активные домены
// и типы документов, обработчик из кода и отсутствие существующей подписки.
import { useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useCreateSubscriptionReplicationSubscriptionsPost,
  useGetSubscriptionOptionsReplicationSubscriptionOptionsGet,
} from "@/api/generated/replication-admin/replication-admin";

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}

const NONE = "__none__";

export const SubscriptionModal = ({ open, onClose, onCreated }: Props) => {
  const [sourceDomain, setSourceDomain] = useState("");
  const [aggregateType, setAggregateType] = useState("");
  const [targetDomain, setTargetDomain] = useState("");
  const [backfill, setBackfill] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const optionsQuery = useGetSubscriptionOptionsReplicationSubscriptionOptionsGet({
    query: {
      enabled: open,
    },
  });
  const options = useMemo(
    () => optionsQuery.data?.data ?? [],
    [optionsQuery.data],
  );

  const sourceDomains = useMemo(
    () => Array.from(new Set(options.map((option) => option.source_domain))),
    [options],
  );
  const aggregateOptions = useMemo(
    () =>
      options.filter((option) => option.source_domain === sourceDomain),
    [options, sourceDomain],
  );
  const targetOptions = useMemo(
    () =>
      options.filter(
        (option) =>
          option.source_domain === sourceDomain &&
          option.aggregate_type === aggregateType,
      ),
    [options, sourceDomain, aggregateType],
  );
  const selectedOption = options.find(
    (option) =>
      option.source_domain === sourceDomain &&
      option.aggregate_type === aggregateType &&
      option.target_domain === targetDomain,
  );
  const backfillAvailable = selectedOption?.backfill_available ?? false;

  const resetSelection = () => {
    setSourceDomain("");
    setAggregateType("");
    setTargetDomain("");
    setBackfill(true);
    setError(null);
  };

  const createMutation = useCreateSubscriptionReplicationSubscriptionsPost({
    mutation: {
      onSuccess: () => {
        resetSelection();
        onCreated();
        onClose();
      },
      onError: (err) => {
        const detail = (err as { response?: { data?: { detail?: unknown } } })
          .response?.data?.detail;
        setError(typeof detail === "string" ? detail : JSON.stringify(detail));
      },
    },
  });

  const submit = () => {
    if (!selectedOption) return;
    createMutation.mutate({
      data: {
        source_domain: selectedOption.source_domain,
        aggregate_type: selectedOption.aggregate_type,
        target_domain: selectedOption.target_domain,
        target_table: selectedOption.target_table,
        backfill: backfillAvailable ? backfill : false,
      },
    });
  };

  const loading = optionsQuery.isLoading;
  const loadError = optionsQuery.isError;
  const noOptions = !loading && !loadError && options.length === 0;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Начать репликацию</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          {loading && (
            <p className="text-sm text-muted-foreground">
              Загрузка доступных пар репликации…
            </p>
          )}
          {loadError && (
            <p className="text-sm text-destructive">
              Не удалось получить доступные пары репликации. Закройте окно и
              попробуйте снова.
            </p>
          )}
          {noOptions && (
            <p className="text-sm text-muted-foreground">
              Нет доступных пар: для всех активных типов документа уже создана
              подписка либо отсутствует обработчик репликации.
            </p>
          )}

          <div className="space-y-1">
            <Label>Домен-источник</Label>
            <Select
              value={sourceDomain || NONE}
              disabled={loading || loadError || noOptions}
              onValueChange={(value) => {
                setSourceDomain(value === NONE ? "" : value);
                setAggregateType("");
                setTargetDomain("");
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Выберите домен" />
              </SelectTrigger>
              <SelectContent>
                {sourceDomains.map((domain) => (
                  <SelectItem key={domain} value={domain}>
                    {domain}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label>Тип документа</Label>
            <Select
              value={aggregateType || NONE}
              disabled={loading || loadError || !sourceDomain}
              onValueChange={(value) => {
                setAggregateType(value === NONE ? "" : value);
                setTargetDomain("");
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Выберите тип документа" />
              </SelectTrigger>
              <SelectContent>
                {aggregateOptions.map((option) => (
                  <SelectItem
                    key={option.aggregate_type}
                    value={option.aggregate_type}
                  >
                    {option.doctype_name} ({option.aggregate_type})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label>Домен-получатель</Label>
            <Select
              value={targetDomain || NONE}
              disabled={loading || loadError || !aggregateType}
              onValueChange={(value) =>
                setTargetDomain(value === NONE ? "" : value)
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Выберите домен" />
              </SelectTrigger>
              <SelectContent>
                {targetOptions.map((option) => (
                  <SelectItem key={option.target_domain} value={option.target_domain}>
                    {option.target_domain}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label>Таблица реплики</Label>
            <Select value={selectedOption?.target_table ?? NONE} disabled>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Определяется обработчиком" />
              </SelectTrigger>
              <SelectContent>
                {selectedOption && (
                  <SelectItem value={selectedOption.target_table}>
                    {selectedOption.target_table}
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <Label>Догон существующих данных</Label>
              {!backfillAvailable && (
                <p className="text-xs text-muted-foreground">
                  Для этого типа догон пока недоступен.
                </p>
              )}
            </div>
            <Switch
              checked={backfill && backfillAvailable}
              disabled={!backfillAvailable}
              onCheckedChange={setBackfill}
            />
          </div>

          {error && (
            <p className="text-sm text-destructive whitespace-pre-wrap">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Отмена
            </Button>
            <Button
              onClick={submit}
              disabled={
                createMutation.isPending ||
                loading ||
                loadError ||
                !selectedOption
              }
            >
              Начать
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};