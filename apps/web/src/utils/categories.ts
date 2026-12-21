// Request categories from the server (managed in the inbox at /admin/kategorien). Loaded once, then cached.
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

/** all categories (including hidden ones), [] while loading */
export function useCategories() {
  const [list, setList] = useState<Category[]>([]);
  useEffect(() => {
    getCategories().then(setList, () => {});
  }, []);
  return list;
}

/** name in the language of the page */
export const categoryLabel = (list: Category[], id: string, lang: "de" | "en" = LANG) => {
  const c = list.find((x) => x.id === id);
  return c ? c[lang] || c.de : id;
};
