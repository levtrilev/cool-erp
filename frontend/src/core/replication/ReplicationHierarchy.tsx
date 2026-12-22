// Иерархия L1 (домен-мастер) → L2 (тип документа) с количествами по статусам
// и подписками под типом (развёрнутый режим, ТЗ §6.2).
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChevronRight, ChevronDown } from "lucide-react";
import type { DomainSummarySchema } from "@/api/generated/coolERP.schemas";
import { statusLabel } from "./replication.constants";

interface Props {
  domains: DomainSummarySchema[];
  onSelectType: (aggregateType: string) => void;
  selectedType: string | null;
}

export const ReplicationHierarchy = ({ domains, onSelectType, selectedType }: Props) => {
  const [openDomains, setOpenDomains] = useState<Set<string>>(new Set());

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
        Задач репликации нет — иерархия пуста.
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
                  <div
                    key={type.aggregate_type}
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
                    <span className="ml-auto flex flex-wrap gap-1">
                      {(type.subscriptions ?? []).map((sub) => (
                        <Badge
                          key={sub.id}
                          variant={sub.is_active ? "default" : "outline"}
                        >
                          {sub.source_domain} → {sub.target_domain}
                          {sub.is_active ? "" : " (выкл.)"}
                        </Badge>
                      ))}
                    </span>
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
