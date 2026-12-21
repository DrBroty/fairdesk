import { PRIORITIES, type Priority } from "@/utils/sla";
import { cn } from "@/utils/tw";

/** only high and urgent stand out, the rest needs no badge */
export function PriorityBadge({ priority }: { priority: Priority }) {
  if (priority !== "high" && priority !== "urgent") return null;
  const color = priority === "urgent" ? "bg-red text-red-foreground" : "border border-control-border text-foreground";
  return <span className={cn("inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", color)}>{PRIORITIES.find((p) => p.id === priority)!.name()}</span>;
}
