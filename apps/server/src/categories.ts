// Request categories ("Topic" in the form), managed in the inbox at /admin/kategorien.
// The category "anderes" always exists (fallback for mail, old values, unknown input). It can be renamed but not hidden.
// Hide instead of delete: old requests keep their name.
import { sql } from "./db";

export const FALLBACK = "anderes";
/** A Discord select can hold at most 25 entries */
export const MAX_ACTIVE = 25;
export const MAX_LABEL = 40;

export interface Category { id: string; de: string; en: string; active: boolean; position: number }

let cache: Category[] | null = null;

/** all categories in order (including hidden ones), 1 query, then from memory */
export async function allCategories(): Promise<Category[]> {
  cache ??= (await sql`SELECT id, label_de AS de, label_en AS en, active, position FROM support.categories ORDER BY position, created_at`) as Category[];
  return cache;
}

export const activeCategories = async () => (await allCategories()).filter((c) => c.active);

/** valid, visible category, otherwise "anderes" */
export async function pickCategory(v: unknown): Promise<string> {
  if (typeof v !== "string") return FALLBACK;
  return (await activeCategories()).some((c) => c.id === v) ? v : FALLBACK;
}

/** for the inbox: any existing category (including hidden ones) */
export const isKnownCategory = async (v: unknown): Promise<boolean> => typeof v === "string" && (await allCategories()).some((c) => c.id === v);

const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, MAX_LABEL) : "");

/** ID from the German name: lower-case letters, digits, hyphens */
function slug(s: string) {
  const base = s
    .toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFKD").replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-").replace(/^-|-$/g, "")
    .slice(0, 30);
  return base || "kategorie";
}

/** create (without id) or rename. Error text or the category */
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

/** visible / hidden. "anderes" always stays visible. */
export async function setCategoryActive(id: string, active: boolean): Promise<string | null> {
  if (id === FALLBACK && !active) return "„Etwas anderes“ bleibt immer da (für Mails und unbekannte Themen).";
  const all = await allCategories();
  if (!all.some((c) => c.id === id)) return "Kategorie gibt es nicht.";
  if (active && all.filter((c) => c.active).length >= MAX_ACTIVE) return `Höchstens ${MAX_ACTIVE} sichtbare Kategorien.`;
  cache = null;
  await sql`UPDATE support.categories SET active = ${active} WHERE id = ${id}`;
  return null;
}

/** new order: all IDs in the desired sequence */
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

/** name in the given language (for mails, Discord). Unknown = ID */
export async function categoryName(id: string, lang: "de" | "en" = "de") {
  const c = (await allCategories()).find((x) => x.id === id);
  return c ? c[lang] : id;
}

/** for tests only */
export const resetCategoryCache = () => (cache = null);
