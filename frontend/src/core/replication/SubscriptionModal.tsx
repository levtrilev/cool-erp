// Модальное окно «Начать репликацию» (ТЗ §4.1, POST /subscriptions — суперадмин).
import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useCreateSubscriptionReplicationSubscriptionsPost } from "@/api/generated/replication-admin/replication-admin";

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}

export const SubscriptionModal = ({ open, onClose, onCreated }: Props) => {
  const [sourceDomain, setSourceDomain] = useState("sales");
  const [aggregateType, setAggregateType] = useState("");
  const [targetDomain, setTargetDomain] = useState("inventory");
  const [targetTable, setTargetTable] = useState("");
  const [backfill, setBackfill] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const createMutation = useCreateSubscriptionReplicationSubscriptionsPost({
    mutation: {
      onSuccess: () => {
        onCreated();
        onClose();
        setAggregateType("");
        setTargetTable("");
        setError(null);
      },
      onError: (err) => {
        const detail = (err as { response?: { data?: { detail?: unknown } } })
          .response?.data?.detail;
        setError(typeof detail === "string" ? detail : JSON.stringify(detail));
      },
    },
  });

  const submit = () => {
    createMutation.mutate({
      data: {
        source_domain: sourceDomain,
        aggregate_type: aggregateType,
        target_domain: targetDomain,
        target_table: targetTable,
        backfill,
      },
    });
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Начать репликацию</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <Label>Домен-источник</Label>
            <Input
              value={sourceDomain}
              onChange={(e) => setSourceDomain(e.target.value)}
              placeholder="sales"
            />
          </div>
          <div className="space-y-1">
            <Label>Тип документа (aggregate_type)</Label>
            <Input
              value={aggregateType}
              onChange={(e) => setAggregateType(e.target.value)}
              placeholder="sales_goods"
            />
          </div>
          <div className="space-y-1">
            <Label>Домен-получатель</Label>
            <Input
              value={targetDomain}
              onChange={(e) => setTargetDomain(e.target.value)}
              placeholder="inventory"
            />
          </div>
          <div className="space-y-1">
            <Label>Таблица реплики</Label>
            <Input
              value={targetTable}
              onChange={(e) => setTargetTable(e.target.value)}
              placeholder="inv_sales_goods_replica"
            />
          </div>
          <div className="flex items-center justify-between">
            <Label>Догон существующих данных (backfill)</Label>
            <Switch checked={backfill} onCheckedChange={setBackfill} />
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
                !sourceDomain ||
                !aggregateType ||
                !targetDomain ||
                !targetTable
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
