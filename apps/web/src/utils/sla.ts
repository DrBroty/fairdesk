import { LANG, t } from "./i18n";

// Prioritäten und Fristen im Postfach. Gerechnet wird auf dem Server (sla.ts), hier nur die Texte.

export type Priority = "low" | "normal" | "high" | "urgent";
export const PRIORITIES: { id: Priority; name: () => string }[] = [
  { id: "urgent", name: () => t("Dringend", "Urgent") },
  { id: "high", name: () => t("Hoch", "High") },
  { id: "normal", name: () => t("Normal", "Normal") },
  { id: "low", name: () => t("Niedrig", "Low") },
];

export interface SlaPart {
  state: "ok" | "soon" | "over" | "paused" | "met" | "missed";
  dueAt: string | null;
}
export interface TicketSla {
  first: SlaPart | null;
  resolve: SlaPart | null;
}
export interface NextDue extends SlaPart {
  kind: "first" | "resolve";
}

/** „14:00“ (heute), „morgen 11:00“, „Mo., 28. Dez., 11:00“ */
export function when(value: string, now = new Date()) {
  const d = new Date(value);
  const locale = LANG === "en" ? "en-GB" : "de-DE";
  const time = d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return time;
  const day = (n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n).toDateString();
  if (d.toDateString() === day(1)) return t(`morgen ${time}`, `tomorrow ${time}`);
  if (d.toDateString() === day(-1)) return t(`gestern ${time}`, `yesterday ${time}`);
  return `${d.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })}, ${time}`;
}

export function dueText({ kind, state, dueAt }: NextDue): { text: string; tone: "over" | "soon" | "calm" } {
  const name = kind === "first" ? t("Erste Antwort", "First answer") : t("Lösung", "Resolution");
  const at = dueAt ? when(dueAt) : "";
  switch (state) {
    case "over":
      return { text: t(`${name} überfällig seit ${at}`, `${name} overdue since ${at}`), tone: "over" };
    case "soon":
      return { text: t(`${name} bis ${at}`, `${name} by ${at}`), tone: "soon" };
    case "ok":
      return { text: t(`${name} bis ${at}`, `${name} by ${at}`), tone: "calm" };
    case "paused":
      return { text: t(`${name}: Uhr steht, Kunde ist dran`, `${name}: paused, waiting for the customer`), tone: "calm" };
    case "met":
      return { text: t(`${name}: pünktlich`, `${name}: on time`), tone: "calm" };
    case "missed":
      return { text: t(`${name}: zu spät`, `${name}: late`), tone: "calm" };
  }
}
