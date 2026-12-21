// Help articles: Markdown files in content/<language>/<name>.md.
// Front matter (between ---): title, description, group (hilfe | bastler), order.
// Headings with a fixed anchor: "## Title {#anchor}". Links "@app/…" point to your own app (APP_URL).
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
  /** sections for search: heading + text */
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

/** link in an article: internal (/artikel/…), to your own app (@app/…, APP_URL), external (https/mailto) */
export function articleHref(href: string): { href: string; external: boolean } | null {
  if (href.startsWith("@app/")) return config.appUrl ? { href: `${config.appUrl}/${href.slice(5)}`, external: true } : null;
  if (href.startsWith("/") && !href.startsWith("//")) return { href, external: false };
  if (href.startsWith("#")) return { href, external: false };
  if (/^(https:|http:|mailto:)/i.test(href)) return { href, external: true };
  return null; // no javascript: and the like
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
      // Articles come from the repo, still do not let raw HTML through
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
        // scroll wide tables sideways on phones instead of breaking the page
        const head = token.header.map((c) => `<th>${this.parser.parseInline(c.tokens)}</th>`).join("");
        const rows = token.rows.map((r) => `<tr>${r.map((c) => `<td>${this.parser.parseInline(c.tokens)}</td>`).join("")}</tr>`).join("");
        return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>\n`;
      },
    },
  });
  return m;
}

/** plain text from Markdown (for search and preview) */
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
  // walkTokens runs while parsing, but we need the anchors earlier for the table of contents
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

/** read all articles (once at startup, then from memory) */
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

/** article in this language, otherwise in German */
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

/** for search: lower case, no accents, ß = ss */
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

/** filler words that do not count in loose search */
const STOP = new Set(
  ("der die das den dem des ein eine einen einem einer und oder aber ich du er sie es wir ihr mein meine meinen mir mich dir dich " +
    "nicht kein keine ist sind war bin hat habe haben wird werden kann können geht gehen wie was wo warum wann wer mit von zu im in " +
    "an am auf für bei aus nach noch schon mehr sehr auch nur so da dann wenn dass man hilfe problem frage bitte hallo hi " +
    "the a an and or my is are not no can how what why with to of in on for help please").split(" "),
);

/**
 * Search across all sections. Every word must appear somewhere in the section or the article title.
 * loose: for sentences (forum titles): drop filler words, some of the words are enough.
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
  // at most 3 hits per article, otherwise one long article fills the whole list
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
