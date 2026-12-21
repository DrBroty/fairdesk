import { t } from "@/utils/i18n";
import { PRIORITIES, type Priority } from "@/utils/sla";
import { cn } from "@/utils/tw";

export type Status = "open" | "answered" | "closed";

/** Status of a request. Customer: from their point of view ("Answered"), support: from the team's ("Open"). */
export function StatusBadge({ status, admin, className }: { status: Status; admin?: boolean; className?: string }) {
  const label = admin
    ? { open: t("Offen", "Open"), answered: t("Beantwortet", "Answered"), closed: t("Geschlossen", "Closed") }[status]
    : { open: t("Wir sind dran", "We're on it"), answered: t("Antwort da", "Answered"), closed: t("Erledigt", "Done") }[status];
  // colours strong enough for text in light and dark
  const color = {
    open: admin ? "bg-orange text-background" : "bg-secondary text-foreground",
    answered: admin ? "bg-secondary text-foreground" : "bg-blue text-blue-foreground",
    closed: "bg-fill text-muted-foreground",
  }[status];
  return <span className={cn("inline-flex shrink-0 items-center rounded-md px-2.5 py-0.5 text-xs font-semibold", color, className)}>{label}</span>;
}

/** only high and urgent stand out, the rest needs no badge */
export function PriorityBadge({ priority }: { priority: Priority }) {
  if (priority !== "high" && priority !== "urgent") return null;
  const color = priority === "urgent" ? "bg-red text-red-foreground" : "border border-control-border text-foreground";
  return <span className={cn("inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-xs font-semibold", color)}>{PRIORITIES.find((p) => p.id === priority)!.name()}</span>;
}
