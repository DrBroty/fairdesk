import { t } from "@/utils/i18n";
import { cn } from "@/utils/tw";

export type Status = "open" | "answered" | "closed";

/** Status einer Anfrage. Kunde: aus seiner Sicht („Antwort da“), Support: aus Support-Sicht („Offen“). */
export function StatusBadge({ status, admin, className }: { status: Status; admin?: boolean; className?: string }) {
  const label = admin
    ? { open: t("Offen", "Open"), answered: t("Beantwortet", "Answered"), closed: t("Geschlossen", "Closed") }[status]
    : { open: t("Wir sind dran", "We're on it"), answered: t("Antwort da", "Answered"), closed: t("Erledigt", "Done") }[status];
  // Farben kräftig genug für Text in hell und dunkel
  const color = {
    open: admin ? "bg-orange text-black" : "bg-secondary text-foreground",
    answered: admin ? "bg-secondary text-foreground" : "bg-blue text-blue-foreground",
    closed: "bg-fill text-muted-foreground",
  }[status];
  return <span className={cn("inline-flex shrink-0 items-center rounded-md px-2.5 py-0.5 text-xs font-semibold", color, className)}>{label}</span>;
}

export const CATEGORIES = [
  { id: "anmeldung", label: () => t("Anmelden & Konto", "Sign-in & account") },
  { id: "fehler", label: () => t("Etwas geht nicht", "Something doesn't work") },
  { id: "frage", label: () => t("Frage zur Nutzung", "How do I …?") },
  { id: "abrechnung", label: () => t("Bezahlung & Rechnung", "Billing & payment") },
  { id: "idee", label: () => t("Idee oder Wunsch", "Idea or wish") },
  { id: "anderes", label: () => t("Etwas anderes", "Something else") },
] as const;

export const categoryLabel = (id: string) => CATEGORIES.find((c) => c.id === id)?.label() ?? id;
