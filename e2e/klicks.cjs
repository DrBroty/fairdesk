// Clicks through both sides of a request: report, answer, note, reply with a file, solved, reopened, next request, keys, drafts.
// Start a fresh server on localhost:3390 first (see CLAUDE.md). Creates its own requests.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const BASE = process.env.BASE || "http://localhost:3390";
const KEY = process.env.SUPPORT_ADMIN_KEY || "k".repeat(40);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

(async () => {
  const browser = await chromium.launch();
  const open = async () => {
    const ctx = await browser.newContext({ locale: "de-DE", viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    ctx.setDefaultTimeout(6000);
    const page = await ctx.newPage();
    page.on("pageerror", (e) => { console.error("page error:", e.message); process.exitCode = 1; });
    return page;
  };
  const step = async (name, fn) => {
    try {
      await fn();
      console.log("ok  ", name);
    } catch (e) {
      console.error("FAIL", name, "\n", e.message);
      process.exit(1);
    }
  };
  const user = await open();
  const team = await open();
  const button = (page, name, exact = false) => page.getByRole("button", { name, exact });
  const see = (page, text) => page.getByText(text).filter({ visible: true }).first().waitFor();

  await step("search without a match takes the text into the form", async () => {
    await user.goto(BASE);
    await user.fill("input[type=search]", "Export bricht ab");
    await user.getByRole("link", { name: /Schick uns deine Frage/ }).click();
    await user.waitForURL("**/melden");
    assert.equal(await user.inputValue("#subject"), "Export bricht ab");
  });
  await step("sending too early names what is missing", async () => {
    await see(user, "Noch 3 Sachen fehlen");
    await button(user, "Absenden").click();
    await user.waitForFunction(() => document.activeElement?.id === "topic");
  });
  await step("draft survives a reload", async () => {
    await user.fill("#body", "Der Export bricht nach zehn Sekunden ab.");
    await user.reload();
    assert.equal(await user.inputValue("#body"), "Der Export bricht nach zehn Sekunden ab.");
    assert.equal(await user.inputValue("#subject"), "Export bricht ab");
  });
  await step("report is sent", async () => {
    await user.locator("fieldset button").nth(2).click();
    await user.fill("#email", "mia@example.com");
    await user.fill("#name", "Mia Sommer");
    await see(user, "Alles da");
    await user.waitForTimeout(3300); // the form token only counts after 3 s
    await button(user, "Absenden").click();
    await user.waitForURL("**/anfrage?neu=*");
    await see(user, "Danke, deine Anfrage ist da.");
    await see(user, "Wir sind dran");
  });
  await step("form is empty again", async () => {
    const link = user.url();
    await user.goto(`${BASE}/melden`);
    assert.equal(await user.inputValue("#subject"), "");
    await user.goto(link);
  });

  const headers = { origin: BASE };
  await team.request.post(`${BASE}/api/auth/schluessel`, { headers, data: { key: KEY } });
  await step("a second request for the queue", async () => {
    const form = (await (await user.request.get(`${BASE}/api/formular`)).json()).token;
    await user.waitForTimeout(3300);
    const r = await user.request.post(`${BASE}/api/anfragen`, { headers, data: { subject: "Zweite Frage", body: "Nur für die Warteschlange.", name: "Ben", email: "ben@example.com", category: "anderes", lang: "de", meta: {}, files: [], website: "", form } });
    assert.ok(r.ok(), await r.text());
  });
  await step("team opens the request from the list", async () => {
    await team.goto(`${BASE}/admin`);
    await team.getByRole("link", { name: /Export bricht ab/ }).click();
    await team.getByRole("heading", { level: 1, name: /Export bricht ab/ }).filter({ visible: true }).waitFor();
  });
  await step("note stays internal", async () => {
    await button(team, "Notiz", true).click();
    await team.fill("#reply", "Nur intern: Timeout prüfen");
    await team.keyboard.press("Control+Enter");
    await see(team, "Notiz gespeichert.");
    await button(team, "Nutzer-Sicht").click();
    await see(team, "Der Export bricht nach zehn Sekunden ab.");
    assert.equal(await team.getByText("Nur intern: Timeout prüfen").filter({ visible: true }).count(), 0);
    await button(team, "Unsere Sicht").click();
    await see(team, "Nur intern: Timeout prüfen");
  });
  await step("answer turns the request over to the person", async () => {
    if ((await button(team, "Notiz", true).getAttribute("aria-pressed")) === "true") await button(team, "Notiz", true).click();
    await team.fill("#reply", "Hallo Mia, wie groß ist die Datei?");
    await button(team, "Senden", true).click();
    await see(team, "Mia ist dran");
    await user.reload();
    await see(user, "Du bist dran");
    await see(user, "wie groß ist die Datei?");
    assert.equal(await user.getByText("Nur intern").count(), 0);
  });
  await step("reply with a picture", async () => {
    await user.fill("#reply", "Etwa 40 MB, siehe Bild.");
    await user.locator("input[type=file]").setInputFiles({ name: "export.png", mimeType: "image/png", buffer: PNG });
    await see(user, "export.png");
    await button(user, "Senden", true).click();
    await see(user, "Wir sind dran");
    await user.locator('a[href*="/api/dateien/"]').first().waitFor();
    assert.equal(await user.inputValue("#reply"), "");
    await team.reload();
    await see(team, "Etwa 40 MB, siehe Bild.");
    await team.locator('a[href*="/api/dateien/"]').first().waitFor();
  });
  await step("person marks it as solved, writing reopens it", async () => {
    await button(user, "Hat sich erledigt").click();
    await see(user, "Als erledigt markiert.");
    await button(user, "Hat sich erledigt").waitFor({ state: "detached" });
    await user.fill("#reply", "Doch noch nicht.");
    await user.keyboard.press("Control+Enter");
    await see(user, "Wir sind dran");
  });
  await step("own requests on the start page and in the list", async () => {
    await user.goto(BASE);
    await see(user, "Deine Anfragen");
    await see(user, "Export bricht ab");
    await user.goto(`${BASE}/anfragen`);
    await see(user, "Export bricht ab");
  });
  await step("send and finish, then on to the next request", async () => {
    await team.reload();
    await team.getByRole("heading", { level: 1, name: /Export bricht ab/ }).filter({ visible: true }).waitFor();
    await team.fill("#reply", "Ist behoben.");
    await button(team, "Senden und erledigen").click();
    await button(team, "Ohne Antwort erledigen").waitFor({ state: "detached" });
    await team.getByRole("link", { name: "Nächste Anfrage" }).click();
    await team.getByRole("heading", { level: 1, name: /Zweite Frage/ }).filter({ visible: true }).waitFor();
    assert.equal(await team.inputValue("#reply"), "");
  });
  await step("keys J, K and R", async () => {
    await team.goto(`${BASE}/admin`);
    await button(team, "Alle Anfragen", true).click();
    await team.waitForTimeout(400);
    await team.keyboard.press("j");
    await team.waitForURL(/\/admin\/[0-9a-f-]{36}/);
    const first = team.url();
    await team.waitForSelector("#reply");
    await team.keyboard.press("j");
    await team.waitForFunction((u) => location.href !== u, first);
    await team.waitForTimeout(300); // the address changes a moment before the page
    await team.keyboard.press("k");
    await team.waitForFunction((u) => location.href === u, first);
    await team.waitForTimeout(300);
    await team.keyboard.press("r");
    await team.waitForFunction(() => document.activeElement?.id === "reply");
    await team.keyboard.type("jk");
    assert.equal(team.url(), first);
    assert.equal(await team.inputValue("#reply"), "jk");
  });
  await step("theme: preview, leaving brings the old one back, saving applies to everyone", async () => {
    const theme = (page) => page.evaluate(() => document.documentElement.dataset.theme);
    await team.goto(`${BASE}/admin/aussehen`);
    const old = await theme(team);
    await team.getByRole("radio", { name: /Beere/ }).check();
    assert.equal(await theme(team), "berry");
    await team.getByRole("link", { name: "Team", exact: true }).click();
    await team.waitForURL("**/admin/team");
    await team.waitForFunction((x) => document.documentElement.dataset.theme === x, old);
    await team.goto(`${BASE}/admin/aussehen`);
    await team.getByRole("radio", { name: /Beere/ }).check();
    await button(team, "Für alle übernehmen").click();
    await see(team, /^Gespeichert/);
    await user.reload();
    assert.equal(await theme(user), "berry");
    await team.getByRole("radio", { name: /Aprikose/ }).check();
    await button(team, "Für alle übernehmen").click();
    await team.waitForFunction(() => document.querySelector("form button[type=submit]")?.disabled);
  });
  await step("name on the team shows in the inbox, not to the person", async () => {
    await team.goto(`${BASE}/admin/konto`);
    await team.getByLabel("Name im Team").fill("Alex Muster");
    await button(team, "Speichern").click();
    await see(team, "Gespeichert.");
  });
  await step("finished requests are found from any list, answer carries the new name", async () => {
    await team.goto(`${BASE}/admin`);
    await team.fill("input[type=search]", "Export");
    await button(team, "In allen Anfragen suchen").click();
    await team.getByRole("link", { name: /Export bricht ab/ }).click();
    await team.getByRole("heading", { level: 1, name: /Export bricht ab/ }).filter({ visible: true }).waitFor();
    await team.fill("#reply", "Noch ein Hinweis.");
    await button(team, "Senden", true).click();
    await see(team, "Alex Muster");
  });
  const id = team.url().split("/").pop();
  await step("link from the answer mail opens on the device of the person", async () => {
    await user.goto(`${BASE}/anfragen/${id}`);
    await user.waitForURL("**/anfrage#*");
    await see(user, "Noch ein Hinweis.");
    assert.equal(await user.getByText("Alex Muster").count(), 0);
  });
  await step("offline for a moment: the conversation stays", async () => {
    const page = await user.context().newPage();
    await page.clock.install();
    await page.goto(user.url());
    await see(page, "Noch ein Hinweis.");
    await page.context().setOffline(true);
    const failed = page.waitForEvent("requestfailed");
    await page.clock.runFor(31_000);
    await failed;
    await see(page, "Noch ein Hinweis.");
    await page.waitForSelector("#reply");
    await page.context().setOffline(false);
    await page.close();
  });
  await step("elsewhere it asks to sign in and then goes on to the right request", async () => {
    const other = await open();
    await other.goto(`${BASE}/anfragen/${id}`);
    await see(other, /Kurz anmelden/);
    await other.goto(`${BASE}/admin/${id}`);
    await other.getByRole("link", { name: "Anmelden" }).click();
    await button(other, "Team: mit Notfall-Schlüssel anmelden").click();
    await other.fill("#key", KEY);
    await button(other, "Anmelden", true).click();
    await other.waitForURL(`**/admin/${id}`);
    // signed in elsewhere: the requests saved on this device stay visible
    await other.evaluate((l) => localStorage.setItem("support-anfragen", l), await user.evaluate(() => localStorage.getItem("support-anfragen")));
    await other.goto(`${BASE}/anfragen`);
    await see(other, "Export bricht ab");
    // signed out on another device: the inbox says so instead of failing over and over
    await team.goto(`${BASE}/admin/konto`);
    await button(team, "Alle anderen Geräte abmelden").click();
    await see(team, "Du bist nur auf diesem Gerät angemeldet.");
    await other.goto(`${BASE}/konto`);
    await see(other, "Nicht angemeldet");
    await button(other, "Auf diesem Gerät vergessen").click();
    await button(other, "Vergessen", true).click();
    await see(other, "Dieses Gerät hat die Anfragen vergessen.");
  });
  await browser.close();
})();
