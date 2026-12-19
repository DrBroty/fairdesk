import { LANG } from "./i18n";

const locale = () => (LANG === "en" ? "en-GB" : "de-DE");

/** kurz: „gerade eben“, „vor 5 Min.“, „14:03“ (heute), „gestern“, „12.11.“, „12.11.2025“ */
export function shortDate(value: string | Date, now = new Date()) {
  const d = new Date(value);
  const diff = (now.getTime() - d.getTime()) / 1000;
  const en = LANG === "en";
  if (diff < 60) return en ? "just now" : "gerade eben";
  if (diff < 3600) return en ? `${Math.floor(diff / 60)} min ago` : `vor ${Math.floor(diff / 60)} Min.`;
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return en ? "yesterday" : "gestern";
  if (d.getFullYear() === now.getFullYear()) return d.toLocaleDateString(locale(), { day: "numeric", month: "short" });
  return d.toLocaleDateString(locale(), { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** lang: „30. Nov. 2026, 14:03“ */
export function longDate(value: string | Date) {
  return new Date(value).toLocaleString(locale(), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
