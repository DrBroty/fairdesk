// Screenshots to look at (320/390/PC, light/dark) in e2e/bilder/. Start the server on localhost:3390 first (see CLAUDE.md)
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:3390";
const KEY = process.env.SUPPORT_ADMIN_KEY || "k".repeat(40);
const SIZES = [["handy320", 320, 700], ["handy390", 390, 800], ["pc", 1280, 800]];
(async () => {
  const browser = await chromium.launch();
  for (const scheme of ["light", "dark"]) {
    for (const [name, width, height] of SIZES) {
      const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      const shot = async (file, full = false) => page.screenshot({ path: `e2e/bilder/${scheme}-${name}-${file}.png`, fullPage: full });
      await page.goto(`${BASE}/`); await page.waitForSelector("h1"); await shot("start", true);
      await page.goto(`${BASE}/melden`); await page.waitForSelector("h1"); await shot("melden", true);
      await page.goto(`${BASE}/artikel/erste-schritte`); await page.waitForSelector("h1"); await shot("artikel", true);
      await page.goto(`${BASE}/anmelden`); await page.waitForSelector("h1"); await shot("login");
      const res = await ctx.request.post(`${BASE}/api/auth/schluessel`, { data: { key: KEY }, headers: { origin: BASE } });
      if (res.ok()) { await page.goto(`${BASE}/admin`); await page.waitForTimeout(800); await shot("postfach"); }
      await ctx.close();
    }
  }
  await browser.close();
})();
