// Anfrage-Kategorien („Thema“ im Formular), im Postfach unter /admin/kategorien einstellbar.
// Die Kategorie "anderes" gibt es immer (Rückfall für Mails, alte Werte, unbekannte Eingaben). Sie lässt sich umbenennen, nicht ausblenden.
// Ausblenden statt löschen: alte Anfragen behalten ihren Namen.
import { sql } from "./db";

export const FALLBACK = "anderes";
/** Discord-Auswahl kann höchstens 25 Einträge */
export const MAX_ACTIVE = 25;
export const MAX_LABEL = 40;

export interface Category { id: string; de: string; en: string; active: boolean; position: number }

let cache: Category[] | null = null;

/** alle Kategorien in Reihenfolge (auch ausgeblendete), 1 Abfrage, danach im Speicher */
export async function allCategories(): Promise<Category[]> {
  cache ??= (await sql`SELECT id, label_de AS de, label_en AS en, active, position FROM support.categories ORDER BY position, created_at`) as Category[];
  return cache;
}

export const activeCategories = async () => (await allCategories()).filter((c) => c.active);

/** gültige, sichtbare Kategorie, sonst "anderes" */
export async function pickCategory(v: unknown): Promise<string> {
  if (typeof v !== "string") return FALLBACK;
  return (await activeCategories()).some((c) => c.id === v) ? v : FALLBACK;
}

/** fürs Postfach: jede vorhandene Kategorie (auch ausgeblendet) */
export const isKnownCategory = async (v: unknown): Promise<boolean> => typeof v === "string" && (await allCategories()).some((c) => c.id === v);

const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, MAX_LABEL) : "");

/** Kennung aus dem deutschen Namen: kleine Buchstaben, Ziffern, Bindestrich */
function slug(s: string) {
  const base = s
    .toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFKD").replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-").replace(/^-|-$/g, "")
    .slice(0, 30);
  return base || "kategorie";
}

/** neu (ohne id) oder umbenennen. Fehlertext oder die Kategorie */
export async function saveCategory(raw: { id?: unknown; de?: unknown; en?: unknown } | null): Promise<{ error: string } | { category: Category }> {
  const de = clean(raw?.de);
  const en = clean(raw?.en) || de;
  if (!de) return { error: "Bitte einen Namen eingeben." };
  const all = await allCategories();
  cache = null;
  if (typeof raw?.id === "string") {
    const [c] = (await sql`UPDATE support.categories SET label_de = ${de}, label_en = ${en} WHERE id = ${raw.id}
      RETURNING id, label_de AS de, label_en AS en, active, position`) as Category[];
    return c ? { category: c } : { error: "Kategorie gibt es nicht." };
  }
  if (all.filter((c) => c.active).length >= MAX_ACTIVE) return { error: `Höchstens ${MAX_ACTIVE} sichtbare Kategorien.` };
  let id = slug(de);
  for (let i = 2; all.some((c) => c.id === id); i++) id = `${slug(de)}-${i}`;
  const position = Math.max(0, ...all.map((c) => c.position)) + 1;
  const [c] = (await sql`INSERT INTO support.categories (id, label_de, label_en, position) VALUES (${id}, ${de}, ${en}, ${position})
    RETURNING id, label_de AS de, label_en AS en, active, position`) as Category[];
  return { category: c! };
}

/** sichtbar / ausgeblendet. "anderes" bleibt immer sichtbar. */
export async function setCategoryActive(id: string, active: boolean): Promise<string | null> {
  if (id === FALLBACK && !active) return "„Etwas anderes“ bleibt immer da (für Mails und unbekannte Themen).";
  const all = await allCategories();
  if (!all.some((c) => c.id === id)) return "Kategorie gibt es nicht.";
  if (active && all.filter((c) => c.active).length >= MAX_ACTIVE) return `Höchstens ${MAX_ACTIVE} sichtbare Kategorien.`;
  cache = null;
  await sql`UPDATE support.categories SET active = ${active} WHERE id = ${id}`;
  return null;
}

/** neue Reihenfolge: alle Kennungen in der gewünschten Folge */
export async function orderCategories(ids: unknown): Promise<string | null> {
  const all = await allCategories();
  if (!Array.isArray(ids) || ids.length !== all.length || new Set(ids).size !== ids.length || !ids.every((id) => all.some((c) => c.id === id)))
    return "Reihenfolge passt nicht. Bitte Seite neu laden.";
  cache = null;
  await sql.begin(async (tx) => {
    for (const [i, id] of (ids as string[]).entries()) await tx`UPDATE support.categories SET position = ${i + 1} WHERE id = ${id}`;
  });
  return null;
}

/** Name in der Sprache (für Mails, Discord). Unbekannt = Kennung */
export async function categoryName(id: string, lang: "de" | "en" = "de") {
  const c = (await allCategories()).find((x) => x.id === id);
  return c ? c[lang] : id;
}

/** nur für Tests */
export const resetCategoryCache = () => (cache = null);
