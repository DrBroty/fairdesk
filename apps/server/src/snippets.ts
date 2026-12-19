// Textbausteine für häufige Antworten im Admin-Postfach. {name} wird beim Einfügen durch den Namen ersetzt (im Browser).
import { sql } from "./db";

export const MAX_SNIPPETS = 200;
export const MAX_SNIPPET_TITLE = 80;
export const MAX_SNIPPET_BODY = 10_000;

export interface Snippet { id: string; title: string; body: string; updatedAt: Date }

export async function listSnippets(): Promise<Snippet[]> {
  return (await sql`SELECT id, title, body, updated_at AS "updatedAt" FROM support.snippets ORDER BY lower(title), created_at`) as Snippet[];
}

/** neu (ohne id) oder ändern. Fehlertext oder der Baustein */
export async function saveSnippet(raw: { id?: unknown; title?: unknown; body?: unknown } | null): Promise<{ error: string } | { snippet: Snippet }> {
  const title = typeof raw?.title === "string" ? raw.title.replace(/\s+/g, " ").trim().slice(0, MAX_SNIPPET_TITLE) : "";
  const body = typeof raw?.body === "string" ? raw.body.replace(/\r\n?/g, "\n").trim().slice(0, MAX_SNIPPET_BODY) : "";
  if (!title) return { error: "Bitte einen Titel eingeben." };
  if (!body) return { error: "Bitte einen Text eingeben." };
  if (typeof raw?.id === "string") {
    const [s] = (await sql`
      UPDATE support.snippets SET title = ${title}, body = ${body}, updated_at = now() WHERE id = ${raw.id}
      RETURNING id, title, body, updated_at AS "updatedAt"`) as Snippet[];
    return s ? { snippet: s } : { error: "Textbaustein gibt es nicht." };
  }
  const [{ n }] = (await sql`SELECT count(*)::int AS n FROM support.snippets`) as { n: number }[];
  if (n >= MAX_SNIPPETS) return { error: `Höchstens ${MAX_SNIPPETS} Textbausteine.` };
  const [s] = (await sql`
    INSERT INTO support.snippets (id, title, body) VALUES (${crypto.randomUUID()}, ${title}, ${body})
    RETURNING id, title, body, updated_at AS "updatedAt"`) as Snippet[];
  return { snippet: s! };
}

export async function deleteSnippet(id: string) {
  await sql`DELETE FROM support.snippets WHERE id = ${id}`;
}
