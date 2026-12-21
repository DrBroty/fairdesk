import { describe, expect, test } from "bun:test";
import { pageHead, robotsTxt, sitemapXml } from "./static";

// Search engines: only the start page + help articles
describe("Suchmaschinen", () => {
  test("Startseite und Artikel dürfen rein, mit eigenem Titel", async () => {
    expect((await pageHead("/")).index).toBe(true);
    const a = await pageHead("/artikel/erste-schritte");
    expect(a.index).toBe(true);
    expect(a.title).toContain("Erste Schritte");
    expect(a.canonical).toEndWith("/artikel/erste-schritte");
  });

  test("Anfragen, Postfach, Anmelden, unbekannte Artikel nie", async () => {
    for (const p of ["/admin", "/admin/bausteine", "/anfragen", "/anfragen/x", "/anfrage", "/anmelden", "/melden", "/artikel/gibt-es-nicht", "/artikel/../admin"]) {
      expect((await pageHead(p)).index).toBe(false);
    }
  });

  test("robots.txt und sitemap.xml", async () => {
    const r = robotsTxt();
    expect(r).toContain("Allow: /artikel/");
    expect(r).toContain("Disallow: /");
    expect(r).toContain("/sitemap.xml");
    const s = await sitemapXml();
    expect(s).toContain("/artikel/erste-schritte</loc>");
    expect(s).not.toContain("/admin");
  });
});
