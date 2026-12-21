import path from "node:path";
import { getArticle, listArticles } from "./articles";
import { config } from "./config";
import { theme, themeId } from "./themes";

const SECURITY = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

// Only our own files. No third-party images or scripts.
const CSP = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// a new theme needs a new address for the icons, otherwise browsers keep the old ones
const iconVersion = (s: string) => s.replace(/\?v=(\d+)/g, `?v=$1-${themeId()}`);
const NOINDEX = "noindex, nofollow, noarchive, nosnippet";

/**
 * Search engines: only the start page and help articles. Never requests, inbox, sign-in or
 * personal links. Articles get title, description and canonical right in the HTML.
 */
export async function pageHead(pathname: string): Promise<{ index: boolean; title: string; description: string; canonical: string | null }> {
  const name = config.productName;
  const base = { title: `Support · ${name}`, description: config.productDescription || `Hilfe zu ${name}. Problem melden und Antworten lesen.` };
  if (pathname === "/") return { index: true, ...base, title: `Hilfe & Support · ${name}`, canonical: `${config.publicUrl}/` };
  const m = pathname.match(/^\/artikel\/([a-z0-9-]+)\/?$/);
  const a = m ? await getArticle(m[1]!, "de") : null;
  if (a) return { index: true, title: `${a.title} · ${name} Hilfe`, description: a.description || base.description, canonical: `${config.publicUrl}/artikel/${a.slug}` };
  return { index: false, ...base, canonical: null };
}

export function robotsTxt() {
  return ["User-agent: *", "Allow: /$", "Allow: /artikel/", "Disallow: /", "", `Sitemap: ${config.publicUrl}/sitemap.xml`, ""].join("\n");
}

export async function sitemapXml() {
  const urls = [`${config.publicUrl}/`, ...(await listArticles("de")).map((a) => `${config.publicUrl}/artikel/${a.slug}`)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(u)}</loc></url>`).join("\n")}\n</urlset>\n`;
}

/** files of the web app, otherwise index.html (app routes such as /artikel/<name>) */
export async function serveStatic(url: URL): Promise<Response> {
  if (url.pathname === "/robots.txt") return new Response(robotsTxt(), { headers: { ...SECURITY, "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
  if (url.pathname === "/sitemap.xml") return new Response(await sitemapXml(), { headers: { ...SECURITY, "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
  const root = path.resolve(config.webDist);
  if (url.pathname === "/manifest.webmanifest") {
    const f = Bun.file(path.join(root, "manifest.webmanifest"));
    if (await f.exists()) {
      const m = { ...(await f.json()), name: `Support · ${config.productName}`, theme_color: theme().support };
      return new Response(iconVersion(JSON.stringify(m)), { headers: { ...SECURITY, "content-type": "application/manifest+json", "cache-control": "no-cache" } });
    }
  }
  let rel: string;
  try {
    rel = decodeURIComponent(url.pathname);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const file = path.resolve(root, `.${path.posix.normalize(`/${rel}`)}`);
  if (file.startsWith(root + path.sep) && !file.endsWith(path.sep)) {
    let f = Bun.file(file);
    // icons: your own file directly in public/ wins, otherwise the one of the theme
    if (path.dirname(file) === root && !(await f.exists())) f = Bun.file(path.join(root, "themes", themeId(), path.basename(file)));
    if (await f.exists()) {
      const immutable = path.basename(file).startsWith("chunk-");
      return new Response(f, {
        headers: { ...SECURITY, "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache" },
      });
    }
  }
  const index = Bun.file(path.join(root, "index.html"));
  if (!(await index.exists())) return new Response("Web-App nicht gebaut (bun run build)", { status: 503 });
  const head = await pageHead(url.pathname);
  const html = iconVersion(await index.text())
    .replace("<html ", `<html data-theme="${themeId()}" `)
    .replace(/(<meta name="theme-color" content=")[^"]*(" media="\(prefers-color-scheme: ?dark\)")/, `$1${theme().dark}$2`)
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(head.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${esc(head.description)}" />`)
    .replace(
      "</head>",
      `<meta name="robots" content="${head.index ? "index, follow" : NOINDEX}" />${head.canonical ? `<link rel="canonical" href="${esc(head.canonical)}" />` : ""}</head>`,
    );
  return new Response(html, {
    headers: {
      ...SECURITY,
      "content-security-policy": CSP,
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-cache",
      ...(head.index ? {} : { "x-robots-tag": NOINDEX }),
    },
  });
}
