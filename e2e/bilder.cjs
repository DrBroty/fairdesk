// Pictures of every page (320/390/tablet/PC, light/dark) in e2e/bilder/. Start the server on localhost:3390 first (see CLAUDE.md).
// Creates a few requests on the first run. Also fails if a page scrolls sideways.
const { chromium } = require("playwright");
const { mkdirSync } = require("node:fs");
const BASE = process.env.BASE || "http://localhost:3390";
const KEY = process.env.SUPPORT_ADMIN_KEY || "k".repeat(40);
const LANG = process.env.LANG_UI === "en" ? "en-GB" : "de-DE";
const OUT = process.env.OUT || "e2e/bilder";
const SIZES = [["handy320", 320, 700], ["handy390", 390, 844], ["tablet", 820, 1100], ["pc", 1440, 900]];
const headers = { origin: BASE };
const EN = LANG.startsWith("en");
const REQUESTS = EN
  ? [
      ["Invitation does not arrive", "Hi, I invited a colleague yesterday, but the email does not arrive. There is nothing in the spam folder either.", "Lena Hartmann", "lena@example.com", "anmeldung"],
      ["Reset link has expired", "The link always says it has expired, even right after the email.", "Tom Berger", "tom@example.com", "anmeldung"],
      ["Where is the invoice for November?", "I need it as a PDF for our accounting.", "Aylin Kaya", "aylin@example.com", "abrechnung"],
      ["App closes on the iPhone", "Since the last update the app closes right after opening. iPhone 14.", "Jonas Weber", "jonas@example.com", "fehler"],
    ]
  : [
      ["Einladung kommt nicht an", "Hallo, ich habe gestern eine Kollegin eingeladen, aber die Mail kommt nicht an. Im Spam ist auch nichts.", "Lena Hartmann", "lena@example.com", "anmeldung"],
      ["Link zum Zurücksetzen ist abgelaufen", "Der Link sagt immer, er sei abgelaufen, auch direkt nach der Mail.", "Tom Berger", "tom@example.com", "anmeldung"],
      ["Wo ist die Rechnung vom November?", "Ich brauche sie als PDF für die Buchhaltung.", "Aylin Kaya", "aylin@example.com", "abrechnung"],
      ["App schließt sich auf dem iPhone", "Seit dem letzten Update geht die App direkt nach dem Öffnen wieder zu. iPhone 14.", "Jonas Weber", "jonas@example.com", "fehler"],
    ];

async function ok(res) {
  if (!res.ok()) throw new Error(`${res.url()} ${res.status()} ${await res.text()}`);
  return res.json();
}
const login = async (ctx) => ok(await ctx.request.post(`${BASE}/api/auth/schluessel`, { headers, data: { key: KEY } }));

async function seed(browser) {
  const ctx = await browser.newContext();
  const post = async (path, data) => ok(await ctx.request.post(BASE + path, { headers, data }));
  const form = (await ok(await ctx.request.get(`${BASE}/api/formular`))).token;
  await new Promise((r) => setTimeout(r, 3300));
  const made = [];
  for (const [subject, body, name, email, category] of REQUESTS)
    made.push({ subject, ...(await post("/api/anfragen", { subject, body, name, email, category, lang: EN ? "en" : "de", meta: {}, files: [], website: "", form })) });
  await login(ctx);
  await post("/api/admin/aussehen", { theme: process.env.THEME || "apricot" });
  const [lena, tom, , jonas] = made;
  const reply = (id, body, note = false) => post(`/api/admin/anfragen/${id}/antworten`, { body, note, close: false });
  await reply(lena.id, EN ? "Known issue, mail server is being checked." : "Bekannt, der Mailserver wird gerade geprüft.", true);
  await reply(lena.id, EN ? "Hi Lena,\n\nI'm looking into it. Which address did you invite?" : "Hallo Lena,\n\nich schaue mir das an. Welche Adresse hast du eingeladen?");
  await post("/api/anfrage/erledigt", { token: tom.access });
  await ok(await ctx.request.patch(`${BASE}/api/admin/anfragen/${jonas.id}`, { headers, data: { priority: "urgent" } }));
  await ctx.close();
  return made;
}

(async () => {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const made = await seed(browser);
  const local = made.map((m) => ({ token: m.access, number: m.number, subject: m.subject, at: new Date().toISOString() }));
  const wide = [];
  // light and dark at the same time, one size after the other
  const run = async (colorScheme) => {
    for (const [name, width, height] of SIZES) {
      const ctx = await browser.newContext({ viewport: { width, height }, colorScheme, locale: LANG, deviceScaleFactor: Number(process.env.SCALE) || 1, reducedMotion: "reduce" });
      const page = await ctx.newPage();
      page.on("pageerror", (e) => console.error("page error:", name, e.message));
      const shot = async (path, file, { full = true, before } = {}) => {
        await page.goto(BASE + path);
        await page.waitForSelector("h1:visible", { timeout: 8000 });
        await page.waitForTimeout(400);
        await before?.();
        if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) wide.push(`${name} ${path}`);
        await page.screenshot({ path: `${OUT}/${colorScheme}-${name}-${file}.png`, fullPage: full });
      };
      await shot("/", "start-neu", { full: false });
      await shot("/", "suche", { full: false, before: async () => { await page.fill("input[type=search]", EN ? "request" : "Anfrage"); await page.waitForTimeout(600); } });
      await shot("/anfragen", "anfragen-leer");
      await page.evaluate((l) => localStorage.setItem("support-anfragen", JSON.stringify(l)), local);
      await shot("/", "start");
      await shot("/melden", "melden", { before: async () => {
        await page.fill("#subject", REQUESTS[0][0]);
        await page.fill("#body", REQUESTS[0][1]);
        await page.locator("fieldset button").nth(1).click();
        await page.waitForTimeout(400);
      } });
      await shot("/anfragen", "anfragen");
      await shot(`/anfrage#${made[0].access}`, "anfrage");
      await shot("/artikel/erste-schritte", "artikel");
      await shot("/konto", "konto");
      await shot("/anmelden", "login");
      await shot("/gibt-es-nicht", "404", { full: false });
      await login(ctx);
      await shot("/admin", "postfach", { full: false });
      await shot(`/admin/${made[0].id}`, "ticket", { full: false });
      await shot(`/admin/${made[0].id}`, "ticket-nutzersicht", { full: false, before: async () => { await page.getByRole("button", { name: EN ? "Their view" : "Nutzer-Sicht" }).click(); } });
      for (const p of ["bausteine", "kategorien", "sla", "team", "aussehen", "artikel", "konto"]) await shot(`/admin/${p}`, `team-${p}`);
      await ctx.close();
    }
  };
  await Promise.all(["light", "dark"].map(run));
  await browser.close();
  if (wide.length) {
    console.error("scrolls sideways:", wide.join(", "));
    process.exit(1);
  }
})();
