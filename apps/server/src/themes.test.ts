import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { config } from "./config";
import { mailHtml } from "./mailhtml";
import { migrate } from "./db";
import { serveStatic } from "./static";
import { DEFAULT_THEME, isTheme, loadTheme, saveTheme, THEMES, themeId, type ThemeId } from "./themes";

const web = path.join(import.meta.dir, "../../web");
const css = await Bun.file(path.join(web, "src/themes.css")).text();
const ids = Object.keys(THEMES) as ThemeId[];

type Colors = Record<string, string>;
const colorsOf = (part: string, id: string): Colors => {
  const block = part.split(`[data-theme="${id}"] {`)[1]?.split("}")[0] ?? "";
  return Object.fromEntries([...block.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]));
};
const [light, dark] = css.split("@media (prefers-color-scheme: dark)") as [string, string];

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
/** text, background, at least (DESIGN.md section 6) */
const PAIRS: [string, string, number][] = [
  ["foreground", "background", 7],
  ["foreground", "secondary", 7],
  ["foreground", "user-soft", 7],
  ["foreground", "support-soft", 7],
  ["foreground", "orange-soft", 7],
  ["muted-foreground", "background", 5.5],
  ["muted-foreground", "secondary", 5.5],
  ["user-foreground", "user", 7],
  ["user-muted", "user", 5.5],
  ["support", "background", 5.5],
  ["support", "secondary", 5.5],
  ["support-foreground", "support", 7],
  ["desk-foreground", "desk", 7],
  ["desk-muted", "desk", 5.5],
  ["action-foreground", "action", 7],
  ["orange", "background", 4.5],
  ["orange", "orange-soft", 4.5],
  ["control-border", "background", 3],
  ["user-strong", "background", 3],
  ["action", "desk", 3],
];

describe("color themes", () => {
  test("themes.css has exactly the themes the server knows", () => {
    expect([...new Set([...css.matchAll(/data-theme="(\w+)"/g)].map((m) => m[1]!))].sort()).toEqual([...ids].sort());
    expect(css).toContain(`:root, [data-theme="${DEFAULT_THEME}"]`);
  });
  for (const id of ids) {
    test(`${id}: same colors on the server, complete and readable in light and dark`, async () => {
      const l = colorsOf(light, id);
      const d = colorsOf(dark, id);
      expect(l.support).toBe(THEMES[id].support);
      expect(d.background).toBe(THEMES[id].dark);
      // dark mode sets everything except the logo on its white tile
      expect(Object.keys(l).filter((k) => !k.startsWith("mark-")).sort()).toEqual(Object.keys(d).sort());
      for (const [name, c] of [["light", l], ["dark", d]] as const)
        for (const [text, back, min] of PAIRS) {
          const got = contrast(c[text]!, c[back]!);
          if (got < min) throw new Error(`${id} ${name}: ${text} on ${back} is ${got.toFixed(2)}, needs ${min}`);
        }
      for (const f of ["icon.svg", "icon.png", "logo-192.png", "apple-touch-icon.png", "maskable-192.png", "maskable-512.png"]) expect(await Bun.file(path.join(web, "public/themes", id, f)).exists()).toBe(true);
      expect(await Bun.file(path.join(web, "public/themes", id, "icon.svg")).text()).toContain(l["mark-user"]!);
    });
  }
});

describe("chosen theme", () => {
  beforeAll(migrate);
  afterAll(() => saveTheme(DEFAULT_THEME));
  test("is stored, loaded again and used in mails", async () => {
    expect(isTheme("berry")).toBe(true);
    expect(isTheme("toString")).toBe(false);
    await saveTheme("berry");
    await loadTheme();
    expect(themeId()).toBe("berry");
    expect(mailHtml({ titel: "Hallo", absaetze: ["Text"] })).toContain(THEMES.berry.support);
  });
  test("page, manifest and icons follow it, your own icon wins", async () => {
    const before = config.webDist;
    const dir = await mkdtemp(path.join(tmpdir(), "fairdesk-"));
    config.webDist = dir;
    try {
      await Bun.write(path.join(dir, "index.html"), '<!doctype html><html lang="de"><head><title>x</title><meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)"/><link rel="icon" href="/icon.svg?v=3"/></head></html>');
      await Bun.write(path.join(dir, "manifest.webmanifest"), '{"theme_color":"#000000","icons":[{"src":"/icon.png?v=3"}]}');
      await Bun.write(path.join(dir, "themes/butter/icon.svg"), "butter");
      await saveTheme("butter");
      const get = async (p: string) => (await serveStatic(new URL(p, "http://localhost"))).text();
      const html = await get("/");
      expect(html).toContain('<html data-theme="butter" lang="de">');
      expect(html).toContain(`content="${THEMES.butter.dark}" media="(prefers-color-scheme: dark)"`);
      expect(html).toContain("/icon.svg?v=3-butter");
      expect(JSON.parse(await get("/manifest.webmanifest"))).toMatchObject({ theme_color: THEMES.butter.support, icons: [{ src: "/icon.png?v=3-butter" }] });
      expect(await get("/icon.svg?v=3-butter")).toBe("butter");
      await Bun.write(path.join(dir, "icon.svg"), "mine");
      expect(await get("/icon.svg")).toBe("mine");
    } finally {
      config.webDist = before;
      await rm(dir, { recursive: true });
    }
  });
});
