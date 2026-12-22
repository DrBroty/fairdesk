// Language of the page: German, English for everyone whose browser is not German.
// Switch at the bottom of the page (the browser remembers it). Texts are right in the code: t("Deutsch", "English").
const KEY = "support-lang";

function detect(): "de" | "en" {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "de" || saved === "en") return saved;
  } catch {
    /* private window */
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
    /* private window */
  }
  window.location.reload();
}
