import { describe, expect, test } from "bun:test";
import { articleHref, loadArticles, norm, parseArticle } from "./articles";
import { config } from "./config";

describe("Artikel", () => {
  test("Kopf, Sprungmarken, Inhaltsverzeichnis", () => {
    const a = parseArticle("x", "de", "---\ntitle: Test\ndescription: Kurz\ngroup: bastler\norder: 3\n---\n\n## Erster Teil {#eins}\n\nText **fett**.\n\n### Unterpunkt {#unter}\n\nMehr.\n");
    expect(a).toMatchObject({ title: "Test", description: "Kurz", group: "bastler", order: 3 });
    expect(a.html).toContain('<h2 id="eins">Erster Teil</h2>');
    expect(a.html).toContain('<h3 id="unter">Unterpunkt</h3>');
    expect(a.toc).toEqual([{ id: "eins", title: "Erster Teil", children: [{ id: "unter", title: "Unterpunkt" }] }]);
  });

  test("kein rohes HTML, keine javascript:-Links, App-Links", () => {
    const before = config.appUrl;
    config.appUrl = "https://app.example.com";
    const a = parseArticle("x", "de", '<script>alert(1)</script>\n\n[böse](javascript:alert(1)) [app](@app/settings) [hier](/artikel/spam)\n');
    expect(a.html).not.toContain("<script>");
    expect(a.html).not.toContain("javascript:");
    expect(a.html).toContain('href="https://app.example.com/settings" target="_blank"');
    config.appUrl = "";
    expect(articleHref("@app/settings")).toBeNull();
    config.appUrl = before;
    expect(a.html).toContain('<a href="/artikel/spam">hier</a>');
    expect(articleHref("//boese.de")).toBeNull();
  });

  test("Hinweis-Kästen und Tabellen", () => {
    const a = parseArticle("x", "de", "> 💡 Tipp\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n");
    expect(a.html).toContain('<div class="callout">');
    expect(a.html).toContain('<div class="table-wrap"><table>');
  });

  test("alle Artikel gibt es auf Deutsch und Englisch, interne Links zeigen auf echte Artikel", async () => {
    const map = await loadArticles();
    const de = [...map.values()].filter((a) => a.lang === "de").map((a) => a.slug).sort();
    const en = [...map.values()].filter((a) => a.lang === "en").map((a) => a.slug).sort();
    expect(de.length).toBeGreaterThan(2);
    expect(en).toEqual(de);
    for (const a of map.values()) {
      for (const [, slug, anchor] of a.html.matchAll(/href="\/artikel\/([a-z0-9-]+)(?:#([a-z0-9-]+))?"/g)) {
        expect(de).toContain(slug!);
        if (anchor) expect(map.get(`${a.lang}/${slug}`)!.html).toContain(`id="${anchor}"`);
      }
    }
  });

  test("Suche ohne Umlaut-Sorgen", () => {
    expect(norm("Größe Straße")).toBe("grosse strasse");
  });
});
