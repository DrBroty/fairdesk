// Anfrage-Kategorien vom Server (im Postfach unter /admin/kategorien einstellbar). Einmal geladen, dann gemerkt.
import { useEffect, useState } from "react";
import { api } from "@/utils/api";
import { LANG } from "@/utils/i18n";

export interface Category { id: string; de: string; en: string; active: boolean }

let promise: Promise<Category[]> | null = null;

export function getCategories(fresh = false) {
  if (fresh) promise = null;
  promise ??= api<Category[]>("/api/kategorien").catch((e) => {
    promise = null;
    throw e;
  });
  return promise;
}

/** alle Kategorien (auch ausgeblendete), [] solange sie laden */
export function useCategories() {
  const [list, setList] = useState<Category[]>([]);
  useEffect(() => {
    getCategories().then(setList, () => {});
  }, []);
  return list;
}

/** Name in der Sprache der Seite. Postfach: immer Deutsch (lang = "de") */
export const categoryLabel = (list: Category[], id: string, lang: "de" | "en" = LANG) => {
  const c = list.find((x) => x.id === id);
  return c ? c[lang] || c.de : id;
};
