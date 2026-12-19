// Hilfe-Artikel: Markdown-Dateien in content/<sprache>/<name>.md (früher /docs in der Mail-App).
// Kopf (zwischen ---): title, description, group (hilfe | bastler), order.
// Überschriften mit fester Sprungmarke: "## Titel {#marke}". Links "@mail/…" zeigen auf die Mail-App.
import { readdir } from "node:fs/promises";
import path from "node:path";
import { Marked, type Tokens } from "marked";
import { config } from "./config";

export const LANGS = ["de", "en"] as const;
export type Lang = (typeof LANGS)[number];
export const isLang = (v: unknown): v is Lang => typeof v === "string" && (LANGS as readonly string[]).includes(v);

export interface TocEntry {
  id: string;
  title: string;
  children: { id: string; title: string }[];
}

export interface Article {
  slug: string;
  lang: Lang;
  title: string;
  description: string;
  group: string;
  order: number;
  html: string;
  toc: TocEntry[];
  /** Abschnitte für die Suche: Überschrift + Text */
  sections: { id: string | null; heading: string; text: string }[];
}

const SLUG = /^[a-z0-9-]{1,60}$/;

function frontmatter(src: string): { meta: Record<string, string>; body: string } {
  const m = src.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { meta: {}, body: src };
  const meta: Record<string, string> = {};
  for (const line of m[1]!.split("\n")) {
    const i = line.indexOf(":");
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { meta, body: src.slice(m[0].length) };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Link aus einem Artikel: intern (/artikel/…), zur eigenen App (@app/…, APP_URL), nach draußen (https/mailto) */
export function articleHref(href: string): { href: string; external: boolean } | null {
  if (href.startsWith("@app/")) return config.appUrl ? { href: `${config.appUrl}/${href.slice(5)}`, external: true } : null;
  if (href.startsWith("/") && !href.startsWith("//")) return { href, external: false };
  if (href.startsWith("#")) return { href, external: false };
  if (/^(https:|http:|mailto:)/i.test(href)) return { href, external: true };
  return null; // javascript: und Co. gibt es nicht
}

const HEADING_ID = /\s*\{#([a-z0-9-]+)\}\s*$/;

function makeMarked() {
  const m = new Marked({ gfm: true });
  m.use({
    walkTokens(token) {
      if (token.type !== "heading") return;
      const t = token as Tokens.Heading & { anchor?: string };
      const hit = t.text.match(HEADING_ID);
      if (!hit) return;
      t.anchor = hit[1];
      t.text = t.text.replace(HEADING_ID, "");
      const last = t.tokens[t.tokens.length - 1];
      if (last && "text" in last && typeof last.text === "string") {
        last.text = last.text.replace(HEADING_ID, "");
        if ("raw" in last) last.raw = last.raw.replace(HEADING_ID, "");
      }
    },
    renderer: {
      heading(token) {
        const t = token as Tokens.Heading & { anchor?: string };
        const id = t.anchor ? ` id="${t.anchor}"` : "";
        return `<h${t.depth}${id}>${this.parser.parseInline(t.tokens)}</h${t.depth}>\n`;
      },
      link(token) {
        const target = articleHref(token.href);
        const text = this.parser.parseInline(token.tokens);
        if (!target) return text;
        const ext = target.external && !target.href.startsWith("mailto:") ? ' target="_blank" rel="noopener noreferrer"' : "";
        return `<a href="${esc(target.href)}"${ext}>${text}</a>`;
      },
      // Artikel kommen aus dem Repo, trotzdem kein rohes HTML durchlassen
      html(token) {
        return esc(token.text);
      },
      image(token) {
        return esc(token.text);
      },
      blockquote(token) {
        return `<div class="callout">${this.parser.parse(token.tokens)}</div>\n`;
      },
      table(token) {
        // breite Tabellen am Handy seitlich schieben statt die Seite zu sprengen
        const head = token.header.map((c) => `<th>${this.parser.parseInline(c.tokens)}</th>`).join("");
        const rows = token.rows.map((r) => `<tr>${r.map((c) => `<td>${this.parser.parseInline(c.tokens)}</td>`).join("")}</tr>`).join("");
        return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>\n`;
      },
    },
  });
  return m;
}

/** einfacher Text aus Markdown (für Suche und Vorschau) */
export function plain(md: string) {
  return md
    .replace(/```[\s\S]*?```/g, (c) => c.replace(/```\w*/g, " "))
    .replace(HEADING_ID, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`>#|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseArticle(slug: string, lang: Lang, src: string): Article {
  const { meta, body } = frontmatter(src);
  const marked = makeMarked();
  const tokens = marked.lexer(body);
  // walkTokens läuft beim Parsen, die Sprungmarken brauchen wir aber vorher fürs Inhaltsverzeichnis
  marked.walkTokens(tokens, (t) => marked.defaults.walkTokens?.(t));
  const html = marked.parser(tokens);

  const toc: TocEntry[] = [];
  const sections: Article["sections"] = [{ id: null, heading: "", text: "" }];
  for (const t of tokens) {
    if (t.type === "heading") {
      const h = t as Tokens.Heading & { anchor?: string };
      const title = plain(h.text);
      if (h.depth === 2 && h.anchor) toc.push({ id: h.anchor, title, children: [] });
      else if (h.depth === 3 && h.anchor && toc.length) toc[toc.length - 1]!.children.push({ id: h.anchor, title });
      if (h.depth <= 3) sections.push({ id: h.anchor ?? null, heading: title, text: "" });
      continue;
    }
    const s = sections[sections.length - 1]!;
    s.text = `${s.text} ${plain(t.raw)}`.trim();
  }
  return {
    slug,
    lang,
    title: meta.title || slug,
    description: meta.description || "",
    group: meta.group || "hilfe",
    order: Number(meta.order) || 99,
    html,
    toc,
    sections: sections.filter((s) => s.heading || s.text),
  };
}

let cache: Map<string, Article> | null = null;
const key = (lang: Lang, slug: string) => `${lang}/${slug}`;

/** alle Artikel einlesen (einmal beim Start, danach aus dem Speicher) */
export async function loadArticles(dir = config.contentDir): Promise<Map<string, Article>> {
  const map = new Map<string, Article>();
  for (const lang of LANGS) {
    let files: string[] = [];
    try {
      files = await readdir(path.join(dir, lang));
    } catch {
      continue;
    }
    for (const f of files) {
      if (!f.endsWith(".md")) continue;
      const slug = f.slice(0, -3);
      if (!SLUG.test(slug)) continue;
      const src = await Bun.file(path.join(dir, lang, f)).text();
      map.set(key(lang, slug), parseArticle(slug, lang, src));
    }
  }
  cache = map;
  return map;
}

async function all() {
  return cache ?? (await loadArticles());
}

/** Artikel in der Sprache, sonst auf Deutsch */
export async function getArticle(slug: string, lang: Lang): Promise<Article | null> {
  if (!SLUG.test(slug)) return null;
  const map = await all();
  return map.get(key(lang, slug)) ?? map.get(key("de", slug)) ?? null;
}

export async function listArticles(lang: Lang) {
  const map = await all();
  const slugs = new Set([...map.values()].map((a) => a.slug));
  const list: Pick<Article, "slug" | "title" | "description" | "group" | "order">[] = [];
  for (const slug of slugs) {
    const a = map.get(key(lang, slug)) ?? map.get(key("de", slug));
    if (a) list.push({ slug: a.slug, title: a.title, description: a.description, group: a.group, order: a.order });
  }
  return list.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
}

/** für die Suche: klein, ohne Akzente, ß = ss */
export function norm(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss");
}

export interface SearchHit {
  slug: string;
  title: string;
  anchor: string | null;
  heading: string;
  snippet: string;
}

function snippet(text: string, words: string[]) {
  const n = norm(text);
  let at = -1;
  for (const w of words) {
    const i = n.indexOf(w);
    if (i >= 0 && (at < 0 || i < at)) at = i;
  }
  if (at < 0) return text.slice(0, 160) + (text.length > 160 ? " …" : "");
  const start = Math.max(0, at - 60);
  const end = Math.min(text.length, start + 180);
  return (start > 0 ? "… " : "") + text.slice(start, end).trim() + (end < text.length ? " …" : "");
}

/** Füllwörter, die bei der lockeren Suche nicht zählen */
const STOP = new Set(
  ("der die das den dem des ein eine einen einem einer und oder aber ich du er sie es wir ihr mein meine meinen mir mich dir dich " +
    "nicht kein keine ist sind war bin hat habe haben wird werden kann können geht gehen wie was wo warum wann wer mit von zu im in " +
    "an am auf für bei aus nach noch schon mehr sehr auch nur so da dann wenn dass man hilfe problem frage bitte hallo hi " +
    "the a an and or my is are not no can how what why with to of in on for help please").split(" "),
);

/**
 * Suche über alle Abschnitte. Jedes Wort muss irgendwo im Abschnitt oder Artikel-Titel vorkommen.
 * loose: für Sätze (Forum-Titel): Füllwörter weg, es reicht ein Teil der Wörter.
 */
export async function searchArticles(query: string, lang: Lang, limit = 12, loose = false): Promise<SearchHit[]> {
  const words = norm(query)
    .split(/[^\p{L}\p{N}@.-]+/u)
    .map((w) => w.replace(/^[.-]+|[.-]+$/g, ""))
    .filter((w) => w.length >= (loose ? 3 : 2) && !(loose && STOP.has(w)))
    .slice(0, 8);
  if (!words.length) return [];
  const map = await all();
  const hits: (SearchHit & { score: number })[] = [];
  for (const meta of await listArticles(lang)) {
    const a = map.get(key(lang, meta.slug)) ?? map.get(key("de", meta.slug))!;
    const title = norm(a.title);
    const desc = norm(a.description);
    for (const s of a.sections) {
      const head = norm(s.heading);
      const text = norm(s.text);
      let score = 0;
      let all = true;
      let found = 0;
      for (const w of words) {
        const inTitle = title.includes(w);
        const inHead = head.includes(w);
        const count = text.split(w).length - 1;
        if (!inTitle && !inHead && !count && !desc.includes(w)) {
          all = false;
          if (loose) continue;
          break;
        }
        found++;
        score += (inTitle ? 6 : 0) + (inHead ? 4 : 0) + Math.min(count, 5) + (desc.includes(w) ? 1 : 0);
      }
      if (loose ? found < Math.max(1, Math.ceil(words.length / 3)) || score < 5 : !all || score === 0) continue;
      hits.push({
        slug: a.slug,
        title: a.title,
        anchor: s.id,
        heading: s.heading,
        snippet: snippet(s.text || a.description, words),
        score,
      });
    }
  }
  hits.sort((x, y) => y.score - x.score);
  // höchstens 3 Treffer je Artikel, sonst füllt ein langer Artikel die ganze Liste
  const per = new Map<string, number>();
  const out: SearchHit[] = [];
  for (const h of hits) {
    const n = per.get(h.slug) ?? 0;
    if (n >= 3) continue;
    per.set(h.slug, n + 1);
    const { score: _s, ...hit } = h;
    out.push(hit);
    if (out.length >= limit) break;
  }
  return out;
}
