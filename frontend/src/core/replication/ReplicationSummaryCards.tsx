// Карточки сводки (свёрнутый режим, ТЗ §6.1): всего/выполнено/не выполнено/
// зависло + подписки/паузы.
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertTriangle } from "lucide-react";
import type { ReplicationSummarySchema } from "@/api/generated/coolERP.schemas";

interface Props {
  summary: ReplicationSummarySchema | null | undefined;
}

const CARDS: Array<{
  key: string;
  label: string;
  pick: (s: ReplicationSummarySchema) => number;
  className?: string;
}> = [
  { key: "total", label: "Всего задач", pick: (s) => s.counts.total ?? 0 },
  {
    key: "completed",
    label: "Выполнено",
    pick: (s) => s.counts.completed ?? 0,
    className: "text-green-700",
  },
  {
    key: "incomplete",
    label: "Не выполнено",
    pick: (s) => s.counts.incomplete ?? 0,
    className: "text-yellow-700",
  },
  {
    key: "stuck",
    label: "Зависло",
    pick: (s) => s.counts.stuck ?? 0,
    className: "text-red-700",
  },
];

export const ReplicationSummaryCards = ({ summary }: Props) => {
  if (!summary) return null;

  return (
    <div className="space-y-4">
      {summary.configuration_error && (
        <div className="flex items-center gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            Ошибка конфигурации реестра репликации (fail-open): примените
            миграцию alterDDL_replication_admin.sql и seed подписок.
          </span>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        {CARDS.map((card) => (
          <Card key={card.key}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {card.label}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className={`text-2xl font-bold ${card.className ?? ""}`}>
                {card.pick(summary)}
              </div>
            </CardContent>
          </Card>
        ))}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Подписки (активных)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {summary.subscriptions_active}
              <span className="text-sm font-normal text-muted-foreground">
                {" "}/ {summary.subscriptions_total}
              </span>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Паузы
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{summary.pauses_active}</div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
