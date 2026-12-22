// Модальное окно «Выключить(удалить данные)» (ТЗ §4.4, DELETE /subscriptions/{id}).
// 409: показать список входящих FK-зависимостей, ничего не удаляя.
import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";
import { useStopSubscriptionReplicationSubscriptionsSubIdDelete } from "@/api/generated/replication-admin/replication-admin";
import type { SubscriptionResponseSchema } from "@/api/generated/coolERP.schemas";

interface Props {
  subscription: SubscriptionResponseSchema | null;
  open: boolean;
  onClose: () => void;
  onStopped: () => void;
}

interface StopConflict {
  message: string;
  dependencies?: Array<{ dependent_table: string; constraint_name: string }>;
}

export const StopModal = ({ subscription, open, onClose, onStopped }: Props) => {
  const [conflict, setConflict] = useState<StopConflict | null>(null);
  const [result, setResult] = useState<{
    deleted_rows: number;
    deleted_tasks: number;
  } | null>(null);

  const stopMutation = useStopSubscriptionReplicationSubscriptionsSubIdDelete({
    mutation: {
      onSuccess: (resp) => {
        setResult(resp.data ?? null);
        setConflict(null);
        onStopped();
      },
      onError: (err) => {
        const status = (err as { response?: { status?: number } }).response
          ?.status;
        const detail = (err as { response?: { data?: { detail?: unknown } } })
          .response?.data?.detail;
        if (status === 409) {
          setConflict(
            typeof detail === "string"
              ? { message: detail }
              : (detail as StopConflict),
          );
        } else {
          setConflict({
            message:
              typeof detail === "string"
                ? detail
                : "Не удалось выключить репликацию",
          });
        }
      },
    },
  });

  const close = () => {
    setConflict(null);
    setResult(null);
    onClose();
  };

  if (!subscription) return null;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && close()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Выключить(удалить данные)</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Подписка:{" "}
            <span className="font-medium">
              {subscription.source_domain} → {subscription.target_domain}
            </span>{" "}
            ({subscription.aggregate_type}, таблица{" "}
            <code>{subscription.target_table}</code>)
          </p>
          <p className="text-sm">
            Будут удалены ВСЕ строки таблицы реплики и все задачи этой пары
            репликации — и завершённые, и ожидающие выполнения. Сама таблица
            остаётся. После «Включить» + «Догнать» задачи будут созданы заново
            только для фактического восстановления данных.
          </p>
          <p className="text-sm text-muted-foreground">
            После выключения подписку можно снова включить кнопкой «Включить»,
            но репликация возобновится только для новых событий: реплика
            останется пустой, а события за время выключения помечены
            обработанными без создания задач.
          </p>
          <p className="text-sm text-muted-foreground">
            Данные восполняются кнопкой «Догнать» в карточке «Паузы и догон» на
            этой же странице:
          </p>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>«Включить» подписку;</li>
            <li>
              выбрать пару в карточке «Паузы и догон» (суперадмин — конкретный
              tenant или «Все тенанты», админ — только свой);
            </li>
            <li>
              нажать «Догнать»: неудачные задачи перезапускаются, а записи
              мастера, которых в реплике нет или которые были обновлены после
              выключения, проходят обычную очередь репликации и записываются в
              реплику в правильном порядке.
            </li>
          </ol>
          <p className="text-sm text-muted-foreground">
            «Начать репликацию» — только для новых пар: создаёт подписку и при
            включённом переключателе «Догон существующих данных» сразу ставит
            в очередь все записи мастера, отсутствующие в реплике. Для
            существующей пары (в том числе выключенной) вернётся ошибка
            «Подписка для этой тройки уже существует» — используйте «Включить»
            + «Догнать».
          </p>

          {conflict && (
            <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4" />
                {conflict.message}
              </div>
              {(conflict.dependencies?.length ?? 0) > 0 && (
                <ul className="mt-2 list-disc pl-5">
                  {conflict.dependencies?.map((dep) => (
                    <li key={dep.constraint_name}>
                      <code>{dep.dependent_table}</code> ({dep.constraint_name})
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {result && (
            <div className="rounded-md border border-green-300 bg-green-50 p-3 text-sm text-green-800">
              Репликация выключена: удалено строк реплики — {result.deleted_rows},
              задач — {result.deleted_tasks}.
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={close}>
              Закрыть
            </Button>
            {!result && (
              <Button
                variant="destructive"
                disabled={stopMutation.isPending}
                onClick={() => stopMutation.mutate({ subId: subscription.id })}
              >
                Выключить(удалить данные)
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
