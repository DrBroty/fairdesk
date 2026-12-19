// Sprache der Seite: Deutsch, Englisch für alle, deren Browser nicht Deutsch ist.
// Umschalten unten auf der Seite (merkt sich der Browser). Texte stehen direkt im Code: t("Deutsch", "English").
const KEY = "support-lang";

function detect(): "de" | "en" {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "de" || saved === "en") return saved;
  } catch {
    /* privat */
  }
  return (navigator.languages?.[0] ?? navigator.language ?? "de").toLowerCase().startsWith("de") ? "de" : "en";
}

export const LANG = detect();
document.documentElement.lang = LANG;

export const t = (de: string, en: string) => (LANG === "en" ? en : de);

export function setLang(lang: "de" | "en") {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* privat */
  }
  window.location.reload();
}
