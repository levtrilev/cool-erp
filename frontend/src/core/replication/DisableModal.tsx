// frontend/src/core/replication/DisableModal.tsx
// Модальное окно «Выключить(сохранить данные)» (ТЗ §4.3,
// PATCH /subscriptions/{id}, is_active=false): пояснение + кнопка
// подтверждения с тем же именем, что и кнопка в строке подписки.
// Строки реплики СОХРАНЯЮТСЯ (в отличие от StopModal — «Выключить(удалить данные)»).
import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useUpdateSubscriptionReplicationSubscriptionsSubIdPatch } from "@/api/generated/replication-admin/replication-admin";
import type { SubscriptionResponseSchema } from "@/api/generated/coolERP.schemas";
import { invalidateReplicationQueries } from "./replicationCache";

interface Props {
  subscription: SubscriptionResponseSchema | null;
  open: boolean;
  onClose: () => void;
}

export const DisableModal = ({ subscription, open, onClose }: Props) => {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const patchMutation = useUpdateSubscriptionReplicationSubscriptionsSubIdPatch({
    mutation: {
      onSuccess: () => {
        invalidateReplicationQueries(queryClient);
        onClose();
      },
      onError: (err) => {
        const detail = (err as { response?: { data?: { detail?: unknown } } })
          .response?.data?.detail;
        setError(
          typeof detail === "string" ? detail : "Не удалось выключить подписку",
        );
      },
    },
  });

  const close = () => {
    setError(null);
    onClose();
  };

  if (!subscription) return null;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && close()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Выключить(сохранить данные)</DialogTitle>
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
            Репликация пары будет остановлена: незавершённые задачи будут
            удалены. Строки реплики СОХРАНЯЮТСЯ — данные остаются на месте.
          </p>
          <p className="text-sm text-muted-foreground">
            Подписку можно снова включить кнопкой «Включить», но репликация
            возобновится только для новых событий: события за время выключения
            помечаются обработанными без создания задач.
          </p>
          <p className="text-sm text-muted-foreground">
            Пробел по существующим данным (изменения, произошедшие во время
            выключения) восполняется кнопкой «Догнать» в карточке «Паузы и
            догон» на этой же странице:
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

          {error && (
            <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4" />
                {error}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={close}>
              Отмена
            </Button>
            <Button
              disabled={patchMutation.isPending}
              onClick={() =>
                patchMutation.mutate({
                  subId: subscription.id,
                  data: { is_active: false },
                })
              }
            >
              Выключить(сохранить данные)
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};