import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { SQL } from "bun";

// The whole server against a real Postgres database (local: TEST_DATABASE_URL, CI: service "postgres").
// Outgoing mail lands in a small fake server via MAIL_OUTBOX_URL (never in production).
const DB = process.env.TEST_DATABASE_URL || "postgres://support:support@localhost:5432/supporttest";
const SECRET = "s".repeat(40);
const ADMIN_KEY = "k".repeat(40);
const KEY = Buffer.alloc(32, 7).toString("base64");
const KEY2 = Buffer.alloc(32, 9).toString("base64");
const ADMIN = "admin@example.test";
const PORT = 3700 + Math.floor(Math.random() * 500);
const BASE = `http://localhost:${PORT}`;
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4a10000000049454e44ae426082", "hex");

let fake: ReturnType<typeof Bun.serve>;
let proc: ReturnType<typeof Bun.spawn>;
const sent: { to: string; subject: string; text: string }[] = [];
// Fake OIDC provider: code → user (mail, verified?), PKCE is checked like at a real provider
const oidcUsers: Record<string, { email: string; email_verified: boolean }> = {
  "code-admin": { email: "Admin@Example.test", email_verified: true },
  "code-offen": { email: "admin@example.test", email_verified: false },
  "code-fremd": { email: "fremd@example.test", email_verified: true },
  "code-kunde": { email: "sso-kunde@example.com", email_verified: true },
};
let oidcChallenge = "";

beforeAll(async () => {
  const sql = new SQL(DB);
  await sql.unsafe("DROP SCHEMA IF EXISTS support CASCADE");
  await sql.close();

  fake = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === "/outbox") {
        sent.push((await req.json()) as (typeof sent)[number]);
        return Response.json({ ok: true });
      }
      // status page (Uptime Kuma): one service is down
      if (url.pathname === "/api/status-page/test") {
        return Response.json({ incidents: [], publicGroupList: [{ name: "Acme", monitorList: [{ id: 1, name: "App" }, { id: 2, name: "Seite" }] }] });
      }
      if (url.pathname === "/oidc/.well-known/openid-configuration") {
        const base = `http://localhost:${fake.port}/oidc`;
        return Response.json({ issuer: base, authorization_endpoint: `${base}/auth`, token_endpoint: `${base}/token`, userinfo_endpoint: `${base}/userinfo` });
      }
      if (url.pathname === "/oidc/token" && req.method === "POST") {
        const f = new URLSearchParams(await req.text());
        const pkce = new Bun.CryptoHasher("sha256").update(f.get("code_verifier") ?? "").digest("base64url");
        if (f.get("client_secret") !== "geheim" || pkce !== oidcChallenge || !oidcUsers[f.get("code") ?? ""]) return Response.json({ error: "invalid_grant" }, { status: 400 });
        return Response.json({ access_token: `tok-${f.get("code")}`, token_type: "Bearer" });
      }
      if (url.pathname === "/oidc/userinfo") {
        const u = oidcUsers[(req.headers.get("authorization") ?? "").replace("Bearer tok-", "")];
        return u ? Response.json(u) : new Response("no", { status: 401 });
      }
      if (url.pathname === "/api/status-page/heartbeat/test") return Response.json({ heartbeatList: { "1": [{ status: 1 }, { status: 0 }], "2": [{ status: 1 }] } });
      return new Response("nf", { status: 404 });
    },
  });

  proc = Bun.spawn(["bun", "src/main.ts"], {
    cwd: `${import.meta.dir}/..`,
    env: {
      ...process.env,
      PORT: String(PORT),
      DATABASE_URL: DB,
      PUBLIC_URL: BASE,
      NODE_ENV: "test",
      INTERN_SECRET: SECRET,
      DATA_KEY: KEY,
      DATA_INDEX_KEY: KEY2,
      SUPPORT_ADMIN_KEY: ADMIN_KEY,
      SUPPORT_ADMINS: ADMIN,
      MAIL_OUTBOX_URL: `http://localhost:${fake.port}/outbox`,
      SUPPORT_IP_LIMIT: "100",
      WEB_DIST: "/nicht-da",
      PRODUCT_NAME: "Acme",
      SUPPORT_EMAIL: "support@example.com",
      STATUS_URL: "https://status.example.com",
      STATUS_SOURCE: `http://localhost:${fake.port}/status/test`,
      SUPPORT_REMIND_HOURS: "0",
      OIDC_ISSUER: `http://localhost:${fake.port}/oidc`,
      OIDC_CLIENT_ID: "fairdesk",
      OIDC_CLIENT_SECRET: "geheim",
      OIDC_NAME: "Test SSO",
    },
    stdout: "ignore",
    stderr: "inherit",
  });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return;
    } catch {
      /* still starting */
    }
    await Bun.sleep(100);
  }
  throw new Error("Server startet nicht");
});

afterAll(() => {
  proc?.kill();
  fake?.stop(true);
});

// answers are loosely typed in tests (json() is unknown otherwise)
type Res = Omit<Response, "json"> & { json(): Promise<any> };

const call = (path: string, init: { method?: string; cookie?: string; json?: unknown; origin?: string | null } = {}) =>
  fetch(`${BASE}${path}`, {
    method: init.method ?? (init.json !== undefined ? "POST" : "GET"),
    headers: {
      "content-type": "application/json",
      ...(init.origin === null ? {} : { origin: init.origin ?? BASE }),
      ...(init.cookie ? { cookie: init.cookie } : {}),
    },
    body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
  }) as Promise<Res>;

const cookieOf = (res: Response) => res.headers.getSetCookie().find((c) => c.startsWith("support_session="))!.split(";")[0]!;

/** sign in through the emergency access (fast, no mail) → cookie */
async function login() {
  const res = await call("/api/auth/schluessel", { json: { key: ADMIN_KEY } });
  expect(res.status).toBe(200);
  return { cookie: cookieOf(res) };
}

/** request a sign-in link, take the code from the mail, redeem it → cookie */
async function loginPerLink() {
  const before = sent.length;
  expect((await call("/api/auth/link", { json: { email: ADMIN } })).status).toBe(200);
  await Bun.sleep(100);
  const mail = sent.slice(before).find((m) => m.to === ADMIN)!;
  const code = mail.text.match(/#code=([\w-]+)/)![1]!;
  const res = await call("/api/auth/redeem", { json: { code } });
  expect(res.status).toBe(200);
  return { cookie: cookieOf(res), code };
}

/** sign in with a code put straight into the database: links by mail are limited to 10 per hour and connection */
async function loginWithCode(email: string) {
  const code = crypto.randomUUID();
  const sql = new SQL(DB);
  await sql`INSERT INTO support.login_links (token_hash, email, expires_at) VALUES (${new Bun.CryptoHasher("sha256").update(code).digest("base64url")}, ${email}, now() + interval '1 minute')`;
  await sql.close();
  const res = await call("/api/auth/redeem", { json: { code } });
  expect(res.status).toBe(200);
  return { cookie: cookieOf(res), user: await res.json() };
}

/** form token like the server's (issued 10 s ago) */
function oldFormToken(ageMs = 10_000) {
  const ts = String(Date.now() - ageMs);
  return `${ts}.${new Bun.CryptoHasher("sha256", `support-form:${SECRET}`).update(ts).digest("base64url")}`;
}

const raw = (p: { from: string; subject: string; body: string; headers?: string[] }) =>
  [`From: ${p.from}`, "To: support@example.com", `Subject: ${p.subject}`, ...(p.headers ?? []), "Content-Type: text/plain; charset=utf-8", "", p.body].join("\r\n");

const inbound = (email: string, secret = SECRET, extra: Record<string, unknown> = {}) =>
  fetch(`${BASE}/api/intern/mail`, { method: "POST", headers: { authorization: secret, "content-type": "application/json" }, body: JSON.stringify({ email, from: "x@y.de", to: "support@example.com", ...extra }) }) as Promise<Res>;

describe("öffentlich", () => {
  test("health + config", async () => {
    expect((await (await call("/api/health")).json()).ok).toBe(true);
    const c = await (await call("/api/config")).json();
    expect(c).toMatchObject({ supportEmail: "support@example.com", statusUrl: "https://status.example.com" });
  });

  test("Artikel: Liste, einzeln, Englisch, Suche", async () => {
    const list = await (await call("/api/artikel")).json();
    expect(list.length).toBeGreaterThan(0);
    const a = await (await call(`/api/artikel/${list[0].slug}`)).json();
    expect(a.title).toBeTruthy();
    expect((await call("/api/artikel/gibts-nicht")).status).toBe(404);
    expect((await call("/api/artikel?lang=en")).status).toBe(200);
    expect((await (await call("/api/suche?q=passwort")).json()).length).toBeGreaterThan(0);
  });

  test("/api/me ohne Anmeldung, Postfach gesperrt", async () => {
    expect((await (await call("/api/me")).json()).user).toBeNull();
    expect((await call("/api/admin/anfragen")).status).toBe(401);
  });
});

describe("Admin-Anmeldung", () => {
  test("Link per Mail: nur für Admin-Adressen, einmal nutzbar", async () => {
    const before = sent.length;
    // unknown address: same answer, but no mail
    expect((await call("/api/auth/link", { json: { email: "fremd@example.test" } })).status).toBe(200);
    await Bun.sleep(100);
    expect(sent.length).toBe(before);
    expect((await call("/api/auth/link", { json: { email: "kaputt" } })).status).toBe(400);

    const { cookie, code } = await loginPerLink();
    const me = await (await call("/api/me", { cookie })).json();
    expect(me.user).toMatchObject({ username: "admin", email: ADMIN, admin: true });
    // redeeming a second time does not work
    expect((await call("/api/auth/redeem", { json: { code } })).status).toBe(401);
    expect((await call("/api/auth/redeem", { json: { code: "falsch" } })).status).toBe(401);
    // no changes without our own Origin
    expect((await call("/api/auth/link", { json: { email: ADMIN }, origin: "https://boese.example" })).status).toBe(403);
    // sign out
    await call("/api/auth/logout", { cookie, json: {} });
    expect((await (await call("/api/me", { cookie })).json()).user).toBeNull();
  });

  test("Notzugang mit Schlüssel", async () => {
    expect((await call("/api/auth/schluessel", { json: { key: "falsch" } })).status).toBe(401);
    const r = await call("/api/auth/schluessel", { json: { key: ADMIN_KEY } });
    expect(r.status).toBe(200);
    expect((await (await call("/api/me", { cookie: cookieOf(r) })).json()).user.email).toBe(ADMIN);
  });
});

describe("Problem melden ohne Konto", () => {
  const form = { subject: "Kann mich nicht anmelden", body: "Seit heute geht das Anmelden nicht mehr.", category: "anmeldung", name: "Tim" };
  let access = "";
  let ticketId = "";
  let number = 0;

  test("ohne Origin abgelehnt (CSRF)", async () => {
    expect((await call("/api/anfragen", { json: { ...form, email: "tim@example.com", form: oldFormToken() }, origin: null })).status).toBe(403);
    expect((await call("/api/anfragen", { json: { ...form, email: "tim@example.com", form: oldFormToken() }, origin: "https://boese.de" })).status).toBe(403);
  });

  test("Adresse fehlt / Schein fehlt / zu schnell / zu viele Links", async () => {
    expect((await call("/api/anfragen", { json: { ...form, form: oldFormToken() } })).status).toBe(400);
    expect((await call("/api/anfragen", { json: { ...form, email: "tim@example.com" } })).status).toBe(400);
    const fresh = ((await (await call("/api/formular")).json()) as { token: string }).token;
    const fast = await call("/api/anfragen", { json: { ...form, email: "tim@example.com", form: fresh } });
    expect(fast.status).toBe(400);
    expect((await fast.json()).error).toContain("schnell");
    const links = await call("/api/anfragen", { json: { ...form, body: "https://a.de https://b.de https://c.de https://d.de", email: "tim@example.com", form: oldFormToken() } });
    expect(links.status).toBe(400);
    const fake2 = oldFormToken().replace(/.$/, (c) => (c === "A" ? "B" : "A"));
    expect((await call("/api/anfragen", { json: { ...form, email: "tim@example.com", form: fake2 } })).status).toBe(400);
    // our own support address is not a valid sender
    expect((await call("/api/anfragen", { json: { ...form, email: "support@example.com", form: oldFormToken() } })).status).toBe(400);
  });

  test("Honigtopf: tut so, als ob, legt aber nichts an", async () => {
    const before = sent.length;
    const r = await call("/api/anfragen", { json: { ...form, email: "bot@example.com", website: "http://spam", form: oldFormToken() } });
    expect(r.status).toBe(200);
    expect((await r.json()).id).toBeNull();
    expect(sent.length).toBe(before);
  });

  test("anlegen: Bestätigung mit Link, Hinweis an Admin", async () => {
    const r = await call("/api/anfragen", { json: { ...form, email: "Tim@Example.com", form: oldFormToken(), meta: { app: "mein", build: "abc1234" } } });
    expect(r.status).toBe(200);
    const d = (await r.json()) as { id: string; number: number; access: string; mailed: boolean };
    expect(d.number).toBeGreaterThanOrEqual(1001);
    expect(d.mailed).toBe(true);
    access = d.access;
    ticketId = d.id;
    number = d.number;
    const mailOut = sent.find((m) => m.to === "tim@example.com")!;
    expect(mailOut.subject).toContain(`[#${number}]`);
    expect(mailOut.text).toContain(`/anfrage#${access}`);
    // the sender's own text is NOT in the confirmation (nobody can send text through us)
    expect(mailOut.text).not.toContain("Seit heute");
    await Bun.sleep(100);
    expect(sent.some((m) => m.to === ADMIN && m.subject.includes(`#${number}`))).toBe(true);
  });

  test("lesen und antworten über den Link", async () => {
    const d = await (await call("/api/anfrage/lesen", { json: { token: access } })).json();
    expect(d.ticket.subject).toBe(form.subject);
    expect(d.messages).toHaveLength(1);
    expect((await call("/api/anfrage/lesen", { json: { token: "falsch" } })).status).toBe(404);
    const a = await call("/api/anfrage/antworten", { json: { token: access, body: "Noch was: Handy ist ein iPhone." } });
    expect(a.status).toBe(200);
    expect((await a.json()).messages).toHaveLength(2);
  });

  test("Kunde meldet sich per Mail-Link an: nur eigene Anfragen, nie das Postfach", async () => {
    const before = sent.length;
    expect((await call("/api/auth/link", { json: { email: "tim@example.com" } })).status).toBe(200);
    await Bun.sleep(100);
    const mail = sent.slice(before).find((m) => m.to === "tim@example.com")!;
    expect(mail.text).toContain("#code=");
    const res = await call("/api/auth/redeem", { json: { code: mail.text.match(/#code=([\w-]+)/)![1]! } });
    expect(res.status).toBe(200);
    expect((await res.json()).admin).toBe(false);
    const cookie = cookieOf(res);
    expect((await (await call("/api/me", { cookie })).json()).user).toMatchObject({ email: "tim@example.com", admin: false });
    const list = await (await call("/api/meine/anfragen", { cookie })).json();
    expect(list.tickets.map((t: { id: string }) => t.id)).toContain(ticketId);
    const one = await (await call("/api/meine/lesen", { cookie, json: { id: ticketId } })).json();
    expect(one.ticket.number).toBe(number);
    expect((await call("/api/meine/antworten", { cookie, json: { id: ticketId, body: "Danke, ich habe noch ein Foto." } })).status).toBe(200);
    // the inbox stays closed
    expect((await call("/api/admin/anfragen", { cookie })).status).toBe(403);
    expect((await call("/api/admin/bausteine", { cookie })).status).toBe(403);
    // another address (admin) does not see this request under "mine"
    const other = await call("/api/auth/schluessel", { json: { key: ADMIN_KEY } });
    expect((await call("/api/meine/lesen", { cookie: cookieOf(other), json: { id: ticketId } })).status).toBe(404);
  });

  test("Admin antwortet → echte Mail an die Adresse, Notiz bleibt intern", async () => {
    const { cookie } = await login();
    expect((await call(`/api/admin/anfragen/${ticketId}/antworten`, { cookie, json: { body: "Nur intern", note: true } })).status).toBe(200);
    const r = await call(`/api/admin/anfragen/${ticketId}/antworten`, { cookie, json: { body: "Bitte einmal neu laden." } });
    expect(await r.json()).toMatchObject({ ok: true, status: "answered", notified: true });
    const reply = sent.find((m) => m.subject === `Re: [#${number}] ${form.subject}`)!;
    expect(reply.text).toContain("Bitte einmal neu laden.");
    // the way back to the request, it does not open without signing in or the personal link
    expect(reply.text).toContain(`${BASE}/anfragen/${ticketId}`);
    expect((await call("/api/meine/lesen", { json: { id: ticketId } })).status).toBe(401);
    const d = await (await call("/api/anfrage/lesen", { json: { token: access } })).json();
    expect(d.ticket.status).toBe("answered");
    expect(d.messages.map((m: { body: string }) => m.body)).not.toContain("Nur intern");
    const adminView = await (await call(`/api/admin/anfragen/${ticketId}`, { cookie })).json();
    expect(adminView.messages.map((m: { author: string }) => m.author)).toEqual(["customer", "customer", "customer", "note", "support"]);
    const list = await (await call(`/api/admin/anfragen?status=all&q=%23${number}`, { cookie })).json();
    expect(list.tickets.map((t: { id: string }) => t.id)).toEqual([ticketId]);
  });

  test("status for saved links, person marks the request as solved, writing reopens it", async () => {
    const state = async (tokens: unknown[]) => (await (await call("/api/anfrage/stand", { json: { tokens } })).json()).tickets;
    const list = await state([access, "falsch", 7]);
    expect(list).toEqual([{ id: ticketId, number, subject: form.subject, status: "answered", updatedAt: expect.any(String) }, null, null]);
    expect((await call("/api/anfrage/stand", { json: { tokens: [access] }, origin: null })).status).toBe(403);

    expect((await call("/api/anfrage/erledigt", { json: { token: "falsch" } })).status).toBe(404);
    const done = await (await call("/api/anfrage/erledigt", { json: { token: access } })).json();
    expect(done.status).toBe("closed");
    expect(done.messages.at(-1)).toMatchObject({ author: "system", body: "Vom Nutzer als erledigt markiert." });
    // twice: no second line
    expect((await (await call("/api/anfrage/erledigt", { json: { token: access } })).json()).messages).toHaveLength(done.messages.length);
    expect((await state([access]))[0].status).toBe("closed");
    // signed in: only for the own address
    const { cookie } = await login();
    expect((await call("/api/meine/erledigt", { cookie, json: { id: ticketId } })).status).toBe(404);

    const again = await (await call("/api/anfrage/antworten", { json: { token: access, body: "Doch noch nicht.", files: [{ name: "foto.png", data: PNG.toString("base64") }] } })).json();
    expect(again.status).toBe("open");
    expect(again.messages.at(-1).files[0]).toMatchObject({ name: "foto.png", type: "image/png" });
    const svg = [{ name: "x.svg", data: Buffer.from("<svg>").toString("base64") }];
    expect((await call("/api/anfrage/antworten", { json: { token: access, body: "Mit SVG", files: svg } })).status).toBe(400);
  });

  test("höchstens 3 Anfragen je Adresse und Tag", async () => {
    for (let i = 0; i < 3; i++) expect((await call("/api/anfragen", { json: { ...form, email: "viel@example.com", form: oldFormToken() } })).status).toBe(200);
    expect((await call("/api/anfragen", { json: { ...form, email: "viel@example.com", form: oldFormToken() } })).status).toBe(429);
  });
});

describe("Mails an support@", () => {
  test("falscher Schlüssel", async () => {
    expect((await inbound(raw({ from: "a@b.de", subject: "x", body: "y" }), "falsch")).status).toBe(401);
  });

  test("neue Anfrage, Antwort mit [#Nummer], fremder Absender, Abwesenheitsnotiz", async () => {
    const r = await (await inbound(raw({ from: "Lena <lena@gmx.de>", subject: "Frage zum Urlaub", body: "Wo trage ich Urlaub ein?" }))).json();
    expect(r).toMatchObject({ ok: true, action: "created", keepCopy: false });
    const n = r.number as number;

    const reply = await (
      await inbound(raw({ from: "lena@gmx.de", subject: `Re: [#${n}] Frage zum Urlaub`, body: "Danke!\n\nAm Mo., 30. Nov. 2026 um 12:00 schrieb support@example.com:\n> Alte Nachricht" }), SECRET, { dmarc: "pass" })
    ).json();
    expect(reply).toMatchObject({ action: "replied", number: n });

    // without a DMARC check only a matching envelope sender counts (same domain) …
    const spoofed = await (await inbound(raw({ from: "lena@gmx.de", subject: `Re: [#${n}] x`, body: "Ich tue nur so" }), SECRET, { from: "angreifer@boese.example" })).json();
    expect(spoofed).toMatchObject({ action: "ignored", reason: "Absender nicht geprüft (DMARC)" });
    // … a Reply-To to the customer is not enough …
    const replyTo = await (
      await inbound(raw({ from: "fremd@gmx.de", subject: `Re: [#${n}] x`, body: "Mitlesen über Reply-To", headers: ["Reply-To: lena@gmx.de"] }), SECRET, { dmarc: "pass" })
    ).json();
    expect(replyTo.action).toBe("created");
    expect(replyTo.number).not.toBe(n);
    // … DMARC fail / none / null is discarded, even if the envelope matches
    for (const dmarc of ["fail", "none", null]) {
      const r2 = await (await inbound(raw({ from: "lena@gmx.de", subject: `Re: [#${n}] x`, body: "x" }), SECRET, { from: "lena@gmx.de", dmarc })).json();
      expect(r2.action).toBe("ignored");
    }
    // two From lines, even with pass: no
    const zwei = await (await inbound(raw({ from: "lena@gmx.de", subject: `Re: [#${n}] x`, body: "x", headers: ["From: angreifer@boese.example"] }), SECRET, { dmarc: "pass" })).json();
    expect(zwei.action).toBe("ignored");
    // headerFrom does not match the From address: no
    const anders = await (await inbound(raw({ from: "lena@gmx.de", subject: `Re: [#${n}] x`, body: "x" }), SECRET, { dmarc: "pass", headerFrom: "angreifer@boese.example" })).json();
    expect(anders.action).toBe("ignored");

    const auto = await (await inbound(raw({ from: "lena@gmx.de", subject: `Abwesend: [#${n}]`, body: "Bin im Urlaub", headers: ["Auto-Submitted: auto-replied"] }))).json();
    expect(auto).toMatchObject({ action: "ignored", keepCopy: true });

    const { cookie } = await login();
    const list = await (await call(`/api/admin/anfragen?status=all&q=%23${n}`, { cookie })).json();
    const t = await (await call(`/api/admin/anfragen/${list.tickets[0].id}`, { cookie })).json();
    expect(t.ticket.subject).toBe("Frage zum Urlaub");
    expect(t.messages.map((m: { body: string }) => m.body)).toEqual(["Wo trage ich Urlaub ein?", "Danke!"]);
    expect(t.messages[1].via).toBe("mail");

    await call(`/api/admin/anfragen/${list.tickets[0].id}/antworten`, { cookie, json: { body: "Unter Urlaub." } });
    expect(sent.some((m) => m.to === "lena@gmx.de" && m.subject.includes(`[#${n}]`))).toBe(true);

    // delete spam
    expect((await call(`/api/admin/anfragen/${list.tickets[0].id}`, { cookie, method: "DELETE" })).status).toBe(200);
    expect((await call(`/api/admin/anfragen/${list.tickets[0].id}`, { cookie })).status).toBe(404);
  });

  test("Anhänge: Anfrage + Kopie beim Betreiber", async () => {
    const mime = [
      "From: max@web.de", "To: support@example.com", "Subject: Screenshot", "MIME-Version: 1.0",
      'Content-Type: multipart/mixed; boundary="b"', "", "--b", "Content-Type: text/plain; charset=utf-8", "", "Siehe Bild.",
      "--b", 'Content-Type: image/png; name="bild.png"', 'Content-Disposition: attachment; filename="bild.png"',
      "Content-Transfer-Encoding: base64", "", "iVBORw0KGgo=", "--b--", "",
    ].join("\r\n");
    expect(await (await inbound(mime)).json()).toMatchObject({ action: "created", keepCopy: true });
  });
});

describe("Anhänge im Formular", () => {
  const base = { email: "bild@example.com", name: "Bild" };
  test("Bild hochladen, Typ wird geprüft", async () => {
    const bad = await call("/api/anfragen", {
      json: { ...base, subject: "Bild kaputt", body: "Siehe Anhang bitte", form: oldFormToken(), files: [{ name: "x.svg", data: Buffer.from("<svg onload=alert(1)>").toString("base64") }] },
    });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toContain("Nur Bilder");

    const r = await (await call("/api/anfragen", { json: { ...base, subject: "Bild dabei", body: "Siehe Anhang bitte", form: oldFormToken(), files: [{ name: "screen.png", data: PNG.toString("base64") }] } })).json();
    const t = await (await call("/api/anfrage/lesen", { json: { token: r.access } })).json();
    const f = t.messages[0].files[0];
    expect(f).toMatchObject({ name: "screen.png", type: "image/png", size: PNG.length });
    const got = await fetch(`${BASE}${f.url}`);
    expect(got.headers.get("content-type")).toBe("image/png");
    expect(got.headers.get("content-security-policy")).toContain("sandbox");
    expect(Buffer.from(await got.arrayBuffer()).equals(PNG)).toBe(true);
    expect((await fetch(`${BASE}/api/dateien/falsch-falsch-falsch-falsch`)).status).toBe(404);
    await Bun.sleep(100);
    expect(sent.some((m) => m.to === ADMIN && m.subject.includes("Bild dabei") && m.text.includes("Anhänge: 1"))).toBe(true);
  });

  test("zu viele oder zu große Anhänge", async () => {
    const four = Array.from({ length: 4 }, () => ({ name: "a.png", data: PNG.toString("base64") }));
    expect((await call("/api/anfragen", { json: { ...base, subject: "Viele", body: "Viele Bilder hier", form: oldFormToken(), files: four } })).status).toBe(400);
    const big = Buffer.alloc(6 * 1024 * 1024);
    PNG.copy(big);
    expect((await call("/api/anfragen", { json: { ...base, subject: "Groß", body: "Großes Bild hier", form: oldFormToken(), files: [{ name: "a.png", data: big.toString("base64") }] } })).status).toBe(400);
  });
});

describe("Textbausteine", () => {
  test("anlegen, ändern, löschen, nur angemeldet", async () => {
    expect((await call("/api/admin/bausteine")).status).toBe(401);
    const { cookie } = await login();
    expect((await call("/api/admin/bausteine", { cookie, json: { title: "", body: "x" } })).status).toBe(400);
    const s1 = await (await call("/api/admin/bausteine", { cookie, json: { title: "Passwort", body: "Hallo {name}, nutze „Passwort vergessen“." } })).json();
    expect(s1.title).toBe("Passwort");
    await call("/api/admin/bausteine", { cookie, json: { id: s1.id, title: "Reset", body: "Neu" } });
    let list = await (await call("/api/admin/bausteine", { cookie })).json();
    expect(list.find((x: { id: string }) => x.id === s1.id)).toMatchObject({ title: "Reset", body: "Neu" });
    expect((await call(`/api/admin/bausteine/${s1.id}`, { cookie, method: "DELETE" })).status).toBe(200);
    list = await (await call("/api/admin/bausteine", { cookie })).json();
    expect(list.some((x: { id: string }) => x.id === s1.id)).toBe(false);
  });
});

describe("Hat das geholfen?", () => {
  test("Ja/Nein ohne Anmeldung, Hinweis nur bei Nein, Zahlen für den Support", async () => {
    const slug = ((await (await call("/api/artikel")).json()) as { slug: string }[])[0]!.slug;
    expect((await call(`/api/artikel/${slug}/feedback`, { json: { helpful: true } })).status).toBe(200);
    expect((await call(`/api/artikel/${slug}/feedback`, { json: { helpful: false, comment: "Wo ist der Knopf?" } })).status).toBe(200);
    expect((await call(`/api/artikel/${slug}/feedback`, { json: { helpful: true, comment: "wird ignoriert" } })).status).toBe(200);
    expect((await call("/api/artikel/gibts-nicht/feedback", { json: { helpful: true } })).status).toBe(404);
    expect((await call(`/api/artikel/${slug}/feedback`, { json: { helpful: "ja" } })).status).toBe(400);
    expect((await call(`/api/artikel/${slug}/feedback`, { json: { helpful: true }, origin: "https://boese.example" })).status).toBe(403);

    const { cookie } = await login();
    const st = await (await call("/api/admin/artikel-feedback", { cookie })).json();
    expect(st.perArticle.find((r: { slug: string }) => r.slug === slug)).toMatchObject({ yes: 2, no: 1 });
    expect(st.comments.map((c: { comment: string }) => c.comment)).toEqual(["Wo ist der Knopf?"]);
  });
});

describe("Störungs-Banner", () => {
  test("ausgefallener Dienst wird gemeldet", async () => {
    const st = await (await call("/api/status")).json();
    expect(st).toMatchObject({ problem: true, down: ["App"], incident: null });
    expect(st.url).toBe("https://status.example.com");
  });
});

describe("Erinnerung", () => {
  test("offene Anfrage ohne Antwort seit 2 Tagen → eine Sammel-Mail, nicht doppelt", async () => {
    // separate process: config reads the environment on first import
    const remindOnce = async (hours: number) => {
      const p = Bun.spawn(["bun", "-e", `const { remindOnce } = await import("./src/reminders"); console.log(await remindOnce(${hours})); process.exit(0)`], {
        cwd: `${import.meta.dir}/..`,
        env: { ...process.env, DATABASE_URL: DB, NODE_ENV: "test", MAIL_OUTBOX_URL: `http://localhost:${fake.port}/outbox`, SUPPORT_ADMINS: ADMIN, SUPPORT_REMIND_HOURS: "0", DATA_KEY: KEY, DATA_INDEX_KEY: KEY2 },
        stdout: "pipe",
        stderr: "inherit",
      });
      return Number((await new Response(p.stdout).text()).trim());
    };
    const r = await (await call("/api/anfragen", { json: { subject: "Wartet lange", body: "Hallo, wer hilft mir?", email: "warte@example.com", form: oldFormToken() } })).json();
    const sql = new SQL(DB);
    await sql`UPDATE support.tickets SET updated_at = now() - interval '3 days' WHERE id = ${r.id}`;
    await sql`UPDATE support.tickets SET reminded_at = now() WHERE id <> ${r.id}`;
    await sql.close();
    const before = sent.length;
    expect(await remindOnce(48)).toBe(1);
    const n = sent.slice(before).find((x) => x.subject.startsWith("Erinnerung"));
    expect(n?.text).toContain(`[#${r.number}] Wartet lange (seit 3 Tagen)`);
    expect(await remindOnce(48)).toBe(0);
  });
});

describe("SLA", () => {
  const targets = { low: { first: null, resolve: null }, normal: { first: 480, resolve: 2400 }, high: { first: 240, resolve: 960 }, urgent: { first: 60, resolve: 480 } };
  const newTicket = async (email: string, subject = "SLA-Test") => {
    const r = await call("/api/anfragen", { json: { subject, body: "Text mit genug Zeichen.", category: "frage", email, form: oldFormToken() } });
    expect(r.status).toBe(200);
    return (await r.json()) as { id: string; number: number };
  };
  const detail = async (id: string, cookie: string) => (await (await call(`/api/admin/anfragen/${id}`, { cookie })).json()).ticket;
  const slaOnce = async () => {
    const p = Bun.spawn(["bun", "-e", `const { slaOnce } = await import("./src/sla"); console.log(await slaOnce()); process.exit(0)`], {
      cwd: `${import.meta.dir}/..`,
      env: { ...process.env, DATABASE_URL: DB, NODE_ENV: "test", MAIL_OUTBOX_URL: `http://localhost:${fake.port}/outbox`, SUPPORT_ADMINS: ADMIN, DATA_KEY: KEY, DATA_INDEX_KEY: KEY2 },
      stdout: "pipe",
      stderr: "inherit",
    });
    return Number((await new Response(p.stdout).text()).trim());
  };

  test("Standard aus, falsche Eingaben abgelehnt, Lesen darf nichts ändern", async () => {
    const { cookie } = await login();
    expect((await call("/api/admin/sla")).status).toBe(401);
    expect(await (await call("/api/admin/sla", { cookie })).json()).toMatchObject({ enabled: false, hours: null });
    expect(await slaOnce()).toBe(0);
    const t = await newTicket("sla0@example.com");
    expect((await detail(t.id, cookie)).sla).toBeNull();
    const hours = { days: [1, 2], from: "09:00", to: "17:00", tz: "Europe/Berlin" };
    for (const bad of [
      { targets: { normal: { first: 0, resolve: 10 } } },
      { targets: { normal: { first: 1.5, resolve: 10 } } },
      { targets: { normal: { first: 20, resolve: 10 } } },
      { targets, hours: { ...hours, days: [] } },
      { targets, hours: { ...hours, days: [8] } },
      { targets, hours: { ...hours, from: "17:00", to: "09:00" } },
      { targets, hours: { ...hours, from: "25:00" } },
      { targets, hours: { ...hours, tz: "Mond/Krater" } },
    ])
      expect((await call("/api/admin/sla", { cookie, json: { enabled: true, ...bad } })).status).toBe(400);
    const ok = await call("/api/admin/sla", { cookie, json: { enabled: false, targets, hours } });
    expect(await ok.json()).toEqual({ enabled: false, targets, hours });
    expect(await (await call("/api/admin/sla", { cookie })).json()).toEqual({ enabled: false, targets, hours });
  });

  test("Priorität, Fristen, Pause, Mail nur einmal je Stufe", async () => {
    const { cookie } = await login();
    const db = new SQL(DB);
    await db`UPDATE support.tickets SET status = 'closed', paused_at = now()`;
    expect((await call("/api/admin/sla", { cookie, json: { enabled: true, targets, hours: null } })).status).toBe(200);
    const a = await newTicket("sla1@example.com", "Bald fällig");
    const b = await newTicket("sla2@example.com", "Neu");
    await db`UPDATE support.tickets SET created_at = now() - interval '7 hours' WHERE id = ${a.id}`;
    expect((await detail(a.id, cookie)).sla).toMatchObject({ first: { state: "soon" }, resolve: { state: "ok" } });

    // customers see neither priority nor deadlines, and cannot send them
    const own = await call("/api/anfragen", { json: { subject: "Will dringend", body: "Text mit genug Zeichen.", category: "frage", email: "sla3@example.com", priority: "urgent", form: oldFormToken() } });
    const { id: c, access } = await own.json();
    const seen = JSON.stringify(await (await call("/api/anfrage/lesen", { json: { token: access } })).json());
    expect(seen).toContain("Will dringend");
    expect(seen).not.toContain("priority");
    expect(seen).not.toContain('"sla"');
    expect((await detail(c, cookie)).priority).toBe("normal");

    let before = sent.length;
    expect(await slaOnce()).toBe(1);
    expect(sent.slice(before).map((m) => m.subject)).toEqual([`Frist läuft bald ab: [#${a.number}] Bald fällig (Erste Antwort)`]);
    expect(await slaOnce()).toBe(0);

    // urgent: 1 h for the first answer, 7 h have passed → overdue and at the top of the list
    expect((await call(`/api/admin/anfragen/${a.id}`, { cookie, method: "PATCH", json: { priority: "quatsch" } })).status).toBe(200);
    expect((await detail(a.id, cookie)).priority).toBe("normal");
    await call(`/api/admin/anfragen/${a.id}`, { cookie, method: "PATCH", json: { priority: "urgent" } });
    const list = (await (await call("/api/admin/anfragen?status=open", { cookie })).json()).tickets;
    expect(list[0]).toMatchObject({ id: a.id, priority: "urgent", due: { kind: "first", state: "over" } });
    expect(list.find((x: { id: string }) => x.id === b.id).due).toMatchObject({ kind: "first", state: "ok" });
    before = sent.length;
    expect(await slaOnce()).toBe(2); // first answer overdue, resolution in its last quarter
    expect(sent.slice(before).map((m) => m.subject)).toEqual([`Frist abgelaufen: [#${a.number}] Bald fällig (Erste Antwort)`]);

    // an answer stops the clock, the customer writes again → it continues
    await call(`/api/admin/anfragen/${a.id}/antworten`, { cookie, json: { body: "Wir schauen." } });
    expect((await detail(a.id, cookie)).sla).toMatchObject({ first: { state: "missed" }, resolve: { state: "paused", dueAt: null } });
    await db`UPDATE support.tickets SET created_at = now() - interval '27 hours', first_reply_at = now() - interval '20 hours', paused_at = now() - interval '20 hours' WHERE id = ${a.id}`;
    await call(`/api/admin/anfragen/${a.id}`, { cookie, method: "PATCH", json: { status: "open" } });
    // ran 7 h, paused 20 h, deadline 8 h → due in 1 h
    const d = await detail(a.id, cookie);
    expect(d.sla.resolve.state).toBe("soon");
    expect(Math.abs(new Date(d.sla.resolve.dueAt).getTime() - Date.now() - 3_600_000)).toBeLessThan(5_000);

    // closing: done, and no more mail
    await call(`/api/admin/anfragen/${a.id}`, { cookie, method: "PATCH", json: { status: "closed" } });
    expect((await detail(a.id, cookie)).sla.resolve.state).toBe("met");
    // without a deadline (low) nothing is sent
    await call(`/api/admin/anfragen/${b.id}`, { cookie, method: "PATCH", json: { priority: "low" } });
    expect((await detail(b.id, cookie)).sla).toEqual({ first: null, resolve: null });
    expect(await slaOnce()).toBe(0);
    await call("/api/admin/sla", { cookie, json: { enabled: false, targets, hours: null } });
    await db.close();
  });
});

describe("Verschlüsselung in der Datenbank", () => {
  const form = { subject: "Streng geheimer Betreff", body: "Inhalt mit Passwort Hunter2 und Details.", category: "anderes", name: "Erika Mustermann" };

  test("nichts davon liegt im Klartext in der Datenbank (Anfrage, Nachricht, Anhang)", async () => {
    const png = PNG.toString("base64");
    const r = await call("/api/anfragen", { json: { ...form, email: "erika@example.com", form: oldFormToken(), files: [{ name: "geheimes-foto.png", data: png }] } });
    expect(r.status).toBe(200);
    const { id } = (await r.json()) as { id: string };
    const sql = new SQL(DB);
    const [t] = await sql`SELECT email, name, subject, email_idx, enc_v FROM support.tickets WHERE id = ${id}`;
    expect(t.enc_v).toBeGreaterThan(0);
    for (const v of [t.email, t.name, t.subject]) expect(v).toMatch(/^v1:/);
    expect(JSON.stringify(t)).not.toMatch(/erika|Mustermann|geheimer/i);
    expect(t.email_idx).not.toContain("erika");
    const [m] = await sql`SELECT body, author_name FROM support.messages WHERE ticket_id = ${id}`;
    expect(m.body).toMatch(/^v1:/);
    expect(m.body).not.toContain("Hunter2");
    expect(m.author_name).not.toContain("Erika");
    const [f] = await sql`SELECT name, data FROM support.files WHERE ticket_id = ${id}`;
    expect(f.name).not.toContain("geheimes-foto");
    expect(Buffer.from(f.data).includes(PNG)).toBe(false);
    await sql.close();
    // support sees everything in plaintext, search still works
    const { cookie } = await login();
    const list = await (await call("/api/admin/anfragen?q=mustermann", { cookie })).json();
    const hit = list.tickets.find((x: { id: string }) => x.id === id);
    expect(hit).toMatchObject({ subject: form.subject, email: "erika@example.com", name: form.name });
    expect(hit.preview).toContain("Hunter2");
    const one = await (await call(`/api/admin/anfragen/${id}`, { cookie })).json();
    expect(one.messages[0].body).toContain("Hunter2");
    expect(one.messages[0].files[0].name).toBe("geheimes-foto.png");
    const file = await fetch(`${BASE}${one.messages[0].files[0].url}`);
    expect(Buffer.from(await file.arrayBuffer()).equals(PNG)).toBe(true);
  });

  test("Bestandsdaten (Klartext von vorher) werden beim Start verschlüsselt und bleiben lesbar", async () => {
    const sql = new SQL(DB);
    const id = crypto.randomUUID();
    const mid = crypto.randomUUID();
    await sql`INSERT INTO support.tickets (id, email, name, subject, category, source, meta) VALUES (${id}, 'Alt@Example.com', 'Alt Kunde', 'Alter Betreff', 'anderes', 'web', '{}')`;
    await sql`INSERT INTO support.messages (id, ticket_id, author, author_name, body, via) VALUES (${mid}, ${id}, 'customer', 'Alt Kunde', 'Alter Text', 'web')`;
    const { cookie } = await login();
    // before the switch: plaintext (enc_v 0) is already displayed correctly
    expect((await (await call(`/api/admin/anfragen/${id}`, { cookie })).json()).ticket.subject).toBe("Alter Betreff");
    const p = Bun.spawn(["bun", "-e", `const { encryptExisting } = await import("./src/datamigrate"); console.log(JSON.stringify(await encryptExisting())); process.exit(0)`], {
      cwd: `${import.meta.dir}/..`,
      env: { ...process.env, DATABASE_URL: DB, NODE_ENV: "test", DATA_KEY: KEY, DATA_INDEX_KEY: KEY2 },
      stdout: "pipe",
      stderr: "inherit",
    });
    const out = JSON.parse(await new Response(p.stdout).text());
    await p.exited;
    expect(out.tickets).toBeGreaterThanOrEqual(1);
    expect(out.messages).toBeGreaterThanOrEqual(1);
    const [t] = await sql`SELECT email, subject, enc_v, email_idx FROM support.tickets WHERE id = ${id}`;
    expect(t.enc_v).toBeGreaterThan(0);
    expect(t.subject).not.toContain("Alter");
    expect(t.email_idx).toBeTruthy();
    const [m] = await sql`SELECT body FROM support.messages WHERE id = ${mid}`;
    expect(m.body).not.toContain("Alter Text");
    await sql.close();
    const view = await (await call(`/api/admin/anfragen/${id}`, { cookie })).json();
    expect(view.ticket).toMatchObject({ subject: "Alter Betreff", email: "alt@example.com", name: "Alt Kunde" });
    expect(view.messages[0].body).toBe("Alter Text");
    // customer sign-in finds the request through the blind index
    const before = sent.length;
    await call("/api/auth/link", { json: { email: "alt@example.com" } });
    await Bun.sleep(100);
    expect(sent.slice(before).some((x) => x.to === "alt@example.com")).toBe(true);
    // a second run does nothing
    const p2 = Bun.spawn(["bun", "-e", `const { encryptExisting } = await import("./src/datamigrate"); const r = await encryptExisting(); console.log(r.tickets + r.messages + r.files); process.exit(0)`], {
      cwd: `${import.meta.dir}/..`,
      env: { ...process.env, DATABASE_URL: DB, NODE_ENV: "test", DATA_KEY: KEY, DATA_INDEX_KEY: KEY2 },
      stdout: "pipe",
    });
    expect((await new Response(p2.stdout).text()).trim()).toBe("0");
  });
});

describe("Anmelden mit Google, GitHub, OIDC", () => {
  const go = (path: string, cookie?: string) => fetch(`${BASE}${path}`, { redirect: "manual", headers: cookie ? { cookie } : {} });
  const loc = (r: Response) => r.headers.get("location") ?? "";

  /** start → redirect to the provider: returns state + cookie */
  async function start() {
    const r = await go("/api/auth/oauth/oidc/start");
    expect(r.status).toBe(302);
    const to = new URL(loc(r));
    expect(to.pathname).toBe("/oidc/auth");
    expect(to.searchParams.get("client_id")).toBe("fairdesk");
    expect(to.searchParams.get("redirect_uri")).toBe(`${BASE}/api/auth/oauth/oidc/callback`);
    expect(to.searchParams.get("code_challenge_method")).toBe("S256");
    oidcChallenge = to.searchParams.get("code_challenge")!;
    const set = r.headers.getSetCookie().find((c) => c.startsWith("support_oauth="))!;
    expect(set).toContain("Path=/api/auth/oauth");
    expect(set).toContain("HttpOnly");
    return { state: to.searchParams.get("state")!, cookie: set.split(";")[0]! };
  }

  test("nur eingerichtete Anbieter", async () => {
    const c = await (await call("/api/config")).json();
    expect(c.loginProviders).toEqual([{ id: "oidc", name: "Test SSO" }]);
    const r = await go("/api/auth/oauth/google/start");
    expect(r.status).toBe(302);
    expect(loc(r)).toBe("/anmelden#fehler=ungueltig");
    expect((await go("/api/auth/oauth/microsoft/start")).status).not.toBe(302);
  });

  test("Team-Adresse → Postfach", async () => {
    const { state, cookie } = await start();
    const r = await go(`/api/auth/oauth/oidc/callback?code=code-admin&state=${state}`, cookie);
    expect(r.status).toBe(302);
    expect(loc(r)).toBe("/anmelden#angemeldet");
    const me = await (await call("/api/me", { cookie: cookieOf(r) })).json();
    expect(me.user).toMatchObject({ email: ADMIN, admin: true });
    // the state cookie is deleted, the same flow does not work twice (the provider's code is used up too)
    expect(r.headers.getSetCookie().some((c) => c.startsWith("support_oauth=;") && c.includes("Max-Age=0"))).toBe(true);
  });

  test("falscher oder fehlender state", async () => {
    const { cookie } = await start();
    expect(loc(await go("/api/auth/oauth/oidc/callback?code=code-admin&state=falsch", cookie))).toBe("/anmelden#fehler=ungueltig");
    const { state } = await start();
    expect(loc(await go(`/api/auth/oauth/oidc/callback?code=code-admin&state=${state}`))).toBe("/anmelden#fehler=ungueltig");
    // a cookie from another provider does not count
    const s2 = await start();
    expect(loc(await go(`/api/auth/oauth/google/callback?code=code-admin&state=${s2.state}`, s2.cookie))).toBe("/anmelden#fehler=ungueltig");
  });

  test("abgebrochen, ungeprüfte Mail, falscher Code, fremde Adresse", async () => {
    let s = await start();
    expect(loc(await go(`/api/auth/oauth/oidc/callback?error=access_denied&state=${s.state}`, s.cookie))).toBe("/anmelden#fehler=abgelehnt");
    s = await start();
    expect(loc(await go(`/api/auth/oauth/oidc/callback?code=code-offen&state=${s.state}`, s.cookie))).toBe("/anmelden#fehler=keine-mail");
    s = await start();
    expect(loc(await go(`/api/auth/oauth/oidc/callback?code=erfunden&state=${s.state}`, s.cookie))).toBe("/anmelden#fehler=fehler");
    s = await start();
    expect(loc(await go(`/api/auth/oauth/oidc/callback?code=code-fremd&state=${s.state}`, s.cookie))).toBe("/anmelden#fehler=kein-zugang");
  });

  test("Kunde mit Anfrage → Meine Anfragen", async () => {
    const r1 = await call("/api/anfragen", { json: { subject: "SSO-Test", body: "Frage zum Anmelden mit SSO.", category: "frage", email: "sso-kunde@example.com", form: oldFormToken() } });
    expect(r1.status).toBe(200);
    const s = await start();
    const r = await go(`/api/auth/oauth/oidc/callback?code=code-kunde&state=${s.state}`, s.cookie);
    expect(loc(r)).toBe("/anmelden#angemeldet");
    const me = await (await call("/api/me", { cookie: cookieOf(r) })).json();
    expect(me.user).toMatchObject({ email: "sso-kunde@example.com", admin: false });
  });
});

describe("Kategorien", () => {
  test("Standard-Liste öffentlich, Verwaltung nur fürs Team", async () => {
    const list = await (await call("/api/kategorien")).json();
    expect(list.map((c: any) => c.id)).toEqual(["anmeldung", "fehler", "frage", "abrechnung", "idee", "anderes"]);
    expect(list[0]).toEqual({ id: "anmeldung", de: "Anmelden & Konto", en: "Sign-in & account", active: true });
    expect((await call("/api/admin/kategorien")).status).toBe(401);
    expect((await call("/api/admin/kategorien", { json: { de: "X" } })).status).toBe(401);
  });

  test("anlegen, umbenennen, Reihenfolge, ausblenden", async () => {
    const { cookie } = await login();
    expect((await call("/api/admin/kategorien", { cookie, json: { de: "  " } })).status).toBe(400);
    const neu = await (await call("/api/admin/kategorien", { cookie, json: { de: "Lieferung & Versand", en: "" } })).json();
    expect(neu).toMatchObject({ id: "lieferung-versand", de: "Lieferung & Versand", en: "Lieferung & Versand", active: true });
    // same name: gets its own ID
    expect((await (await call("/api/admin/kategorien", { cookie, json: { de: "Lieferung & Versand" } })).json()).id).toBe("lieferung-versand-2");
    expect((await call("/api/admin/kategorien", { cookie, json: { id: "lieferung-versand", de: "Lieferung", en: "Delivery" } })).status).toBe(200);

    let all = await (await call("/api/admin/kategorien", { cookie })).json();
    const ids: string[] = all.map((c: any) => c.id);
    expect(ids.at(-1)).toBe("lieferung-versand-2");
    // order: new one to the front
    const order = ["lieferung-versand", ...ids.filter((x) => x !== "lieferung-versand")];
    expect((await call("/api/admin/kategorien/reihenfolge", { cookie, json: { ids: order.slice(1) } })).status).toBe(400);
    expect((await call("/api/admin/kategorien/reihenfolge", { cookie, json: { ids: order } })).status).toBe(200);
    expect((await (await call("/api/kategorien")).json())[0]).toMatchObject({ id: "lieferung-versand", en: "Delivery" });

    // "anderes" always stays visible
    expect((await call("/api/admin/kategorien/anderes", { cookie, method: "PATCH", json: { active: false } })).status).toBe(400);
    expect((await call("/api/admin/kategorien/gibtsnicht", { cookie, method: "PATCH", json: { active: false } })).status).toBe(400);
    expect((await call("/api/admin/kategorien/idee", { cookie, method: "PATCH", json: { active: false } })).status).toBe(200);
    all = await (await call("/api/kategorien")).json();
    expect(all.find((c: any) => c.id === "idee").active).toBe(false);
  });

  test("Formular: ausgeblendete oder unbekannte Kategorie wird zu „anderes“", async () => {
    const { cookie } = await login();
    const mk = async (category: string, email: string) => {
      const r = await call("/api/anfragen", { json: { subject: "Kategorie-Test", body: "Text mit genug Zeichen.", category, email, form: oldFormToken() } });
      expect(r.status).toBe(200);
      const { id } = await r.json();
      return (await (await call(`/api/admin/anfragen/${id}`, { cookie })).json()).ticket;
    };
    expect((await mk("lieferung-versand", "kat1@example.com")).category).toBe("lieferung-versand");
    expect((await mk("idee", "kat2@example.com")).category).toBe("anderes");
    const t = await mk("<script>", "kat3@example.com");
    expect(t.category).toBe("anderes");
    // the inbox may also set a hidden category, but not an invented one
    await call(`/api/admin/anfragen/${t.id}`, { cookie, method: "PATCH", json: { category: "idee" } });
    expect((await (await call(`/api/admin/anfragen/${t.id}`, { cookie })).json()).ticket.category).toBe("idee");
    await call(`/api/admin/anfragen/${t.id}`, { cookie, method: "PATCH", json: { category: "erfunden" } });
    expect((await (await call(`/api/admin/anfragen/${t.id}`, { cookie })).json()).ticket.category).toBe("idee");
  });
});

describe("Team und Rollen", () => {
  /** sign-in link for any team address → cookie */
  async function loginAs(email: string) {
    const before = sent.length;
    expect((await call("/api/auth/link", { json: { email } })).status).toBe(200);
    await Bun.sleep(100);
    const mail = sent.slice(before).find((m) => m.to === email);
    if (!mail) return null;
    const res = await call("/api/auth/redeem", { json: { code: mail.text.match(/#code=([\w-]+)/)![1]! } });
    return { cookie: cookieOf(res), user: await res.json() };
  }
  const newTicket = async (email: string) => {
    const r = await call("/api/anfragen", { json: { subject: "Rollen-Test", body: "Text mit genug Zeichen.", category: "frage", email, form: oldFormToken() } });
    expect(r.status).toBe(200);
    return (await r.json()).id as string;
  };

  test("nur Admins verwalten das Team, Adressen aus der .env sind fest", async () => {
    const { cookie } = await login();
    expect((await call("/api/admin/team")).status).toBe(401);
    expect(await (await call("/api/admin/team", { cookie })).json()).toMatchObject([{ email: ADMIN, role: "admin", fixed: true }]);
    expect((await call("/api/admin/team", { cookie, json: { email: "kaputt", role: "agent" } })).status).toBe(400);
    expect((await call("/api/admin/team", { cookie, json: { email: "a@example.test", role: "chef" } })).status).toBe(400);
    expect((await call("/api/admin/team", { cookie, json: { email: ADMIN.toUpperCase(), role: "viewer" } })).status).toBe(400);
    expect((await call("/api/admin/team/entfernen", { cookie, json: { email: ADMIN } })).status).toBe(400);
    expect((await call("/api/admin/team/entfernen", { cookie, json: { email: "niemand@example.test" } })).status).toBe(400);
  });

  test("Farb-Thema: nur Admins, nur bekannte Themen", async () => {
    const { cookie } = await login();
    expect((await call("/api/admin/aussehen", { json: { theme: "berry" } })).status).toBe(401);
    expect((await call("/api/admin/aussehen", { cookie, json: { theme: "neon" } })).status).toBe(400);
    expect(await (await call("/api/admin/aussehen", { cookie, json: { theme: "lilac" } })).json()).toEqual({ theme: "lilac" });
  });

  test("Agent: antworten ja, Einstellungen, Team und Löschen nein", async () => {
    const { cookie } = await login();
    expect(await loginAs("agent@example.test")).toBeNull();
    expect((await call("/api/admin/team", { cookie, json: { email: "Agent@Example.test", role: "agent" } })).status).toBe(200);
    const agent = (await loginAs("agent@example.test"))!;
    expect(agent.user).toMatchObject({ role: "agent", team: true, admin: false });

    const before = sent.length;
    const id = await newTicket("rolle1@example.com");
    await Bun.sleep(100);
    expect(sent.slice(before).some((m) => m.to === "agent@example.test")).toBe(true);

    const c = agent.cookie;
    expect((await call("/api/admin/anfragen", { cookie: c })).status).toBe(200);
    expect((await call(`/api/admin/anfragen/${id}/antworten`, { cookie: c, json: { body: "Hallo!" } })).status).toBe(200);
    expect((await call(`/api/admin/anfragen/${id}`, { cookie: c, method: "PATCH", json: { status: "closed" } })).status).toBe(200);
    expect((await call("/api/admin/bausteine", { cookie: c })).status).toBe(200);
    expect((await call(`/api/admin/anfragen/${id}`, { cookie: c, method: "PATCH", json: { priority: "high" } })).status).toBe(200);
    expect((await call("/api/admin/sla", { cookie: c, json: { enabled: false } })).status).toBe(403);
    for (const [path, init] of [
      ["/api/admin/aussehen", { json: { theme: "berry" } }],
      ["/api/admin/team", {}],
      ["/api/admin/team", { json: { email: "agent@example.test", role: "admin" } }],
      ["/api/admin/team/entfernen", { json: { email: "agent@example.test" } }],
      ["/api/admin/kategorien", { json: { de: "Neu" } }],
      ["/api/admin/kategorien/frage", { method: "PATCH", json: { active: false } }],
      ["/api/admin/bausteine", { json: { title: "x", body: "y" } }],
      [`/api/admin/anfragen/${id}`, { method: "DELETE" }],
    ] as const)
      expect((await call(path, { cookie: c, ...init })).status).toBe(403);
  });

  test("Lesen: nur ansehen, keine Hinweis-Mails", async () => {
    const { cookie } = await login();
    await call("/api/admin/team", { cookie, json: { email: "lesen@example.test", role: "viewer" } });
    const { cookie: c } = (await loginAs("lesen@example.test"))!;
    const before = sent.length;
    const id = await newTicket("rolle2@example.com");
    await Bun.sleep(100);
    expect(sent.slice(before).some((m) => m.to === "lesen@example.test")).toBe(false);
    expect((await call(`/api/admin/anfragen/${id}`, { cookie: c })).status).toBe(200);
    expect((await call(`/api/admin/anfragen/${id}/antworten`, { cookie: c, json: { body: "Hallo!" } })).status).toBe(403);
    expect((await call(`/api/admin/anfragen/${id}/antworten`, { cookie: c, json: { body: "Notiz", note: true } })).status).toBe(403);
    expect((await call(`/api/admin/anfragen/${id}`, { cookie: c, method: "PATCH", json: { status: "closed" } })).status).toBe(403);
  });

  test("Rolle ändern und Entfernen gelten sofort", async () => {
    const { cookie } = await login();
    const { cookie: c } = (await loginAs("agent@example.test"))!;
    await call("/api/admin/team", { cookie, json: { email: "agent@example.test", role: "admin" } });
    expect((await call("/api/admin/team", { cookie: c })).status).toBe(200);
    await call("/api/admin/team", { cookie, json: { email: "agent@example.test", role: "viewer" } });
    expect((await call("/api/admin/team", { cookie: c })).status).toBe(403);
    expect((await call("/api/admin/team/entfernen", { cookie, json: { email: "agent@example.test" } })).status).toBe(200);
    expect((await call("/api/admin/anfragen", { cookie: c })).status).toBe(401);
    expect(await loginAs("agent@example.test")).toBeNull();
    // added again: the old session does not come back to life
    await call("/api/admin/team", { cookie, json: { email: "agent@example.test", role: "agent" } });
    expect((await call("/api/admin/anfragen", { cookie: c })).status).toBe(401);
  });

  test("Kunden kommen nicht ins Postfach", async () => {
    await newTicket("rolle3@example.com");
    const k = await loginWithCode("rolle3@example.com");
    expect(k.user).toMatchObject({ role: null, team: false, admin: false });
    expect((await call("/api/admin/anfragen", { cookie: k.cookie })).status).toBe(403);
  });

  test("Kunde kommt ins Team: gleiche Anmeldung reicht, Entfernen wirft raus", async () => {
    const { cookie } = await login();
    await newTicket("wechsel@example.com");
    const k = await loginWithCode("wechsel@example.com");
    expect((await call("/api/admin/anfragen", { cookie: k.cookie })).status).toBe(403);
    await call("/api/admin/team", { cookie, json: { email: "wechsel@example.com", role: "agent" } });
    expect((await (await call("/api/me", { cookie: k.cookie })).json()).user).toMatchObject({ role: "agent", team: true });
    expect((await call("/api/admin/anfragen", { cookie: k.cookie })).status).toBe(200);
    await call("/api/admin/team/entfernen", { cookie, json: { email: "wechsel@example.com" } });
    expect((await call("/api/admin/anfragen", { cookie: k.cookie })).status).toBe(401);
  });

  test("erledigen und wieder öffnen ohne Antwort steht im Verlauf, auch für den Kunden", async () => {
    const { cookie } = await login();
    const id = await newTicket("verlauf@example.com");
    const patch = (status: string) => call(`/api/admin/anfragen/${id}`, { cookie, method: "PATCH", json: { status } });
    for (const s of ["closed", "closed", "open", "answered", "open"]) expect((await patch(s)).status).toBe(200);
    const k = await loginWithCode("verlauf@example.com");
    const d = await (await call("/api/meine/lesen", { cookie: k.cookie, json: { id } })).json();
    expect(d.ticket.status).toBe("open");
    expect(d.messages.map((m: { body: string }) => m.body).slice(1)).toEqual(["Vom Support als erledigt markiert.", "Vom Support wieder geöffnet."]);
  });
});

describe("Konto", () => {
  test("Name im Team: verschlüsselt, steht an Antworten, Kunden sehen ihn nicht", async () => {
    const { cookie } = await login();
    expect((await call("/api/konto")).status).toBe(401);
    expect(await (await call("/api/konto", { cookie })).json()).toMatchObject({ email: ADMIN, name: "admin", role: "admin" });
    expect((await call("/api/konto", { cookie, method: "PATCH", json: { name: 7 } })).status).toBe(400);
    expect((await call("/api/konto", { cookie, method: "PATCH", json: { name: "  Alex\nMuster " } })).status).toBe(200);
    expect((await (await call("/api/me", { cookie })).json()).user.username).toBe("Alex Muster");
    // survives the next sign-in
    const again = await login();
    expect((await (await call("/api/me", { cookie: again.cookie })).json()).user.username).toBe("Alex Muster");
    const sql = new SQL(DB);
    const [u] = await sql`SELECT display_name FROM support.users WHERE id = ${`admin:${ADMIN}`}`;
    await sql.close();
    expect(u.display_name).toStartWith("v1:");

    const r = await (await call("/api/anfragen", { json: { subject: "Konto-Test", body: "Text mit genug Zeichen.", category: "frage", email: "konto@example.com", form: oldFormToken() } })).json();
    await call(`/api/admin/anfragen/${r.id}/antworten`, { cookie, json: { body: "Hallo!" } });
    expect((await (await call(`/api/admin/anfragen/${r.id}`, { cookie })).json()).messages.at(-1).name).toBe("Alex Muster");
    expect(JSON.stringify(await (await call("/api/anfrage/lesen", { json: { token: r.access } })).json())).not.toContain("Alex");

    await call("/api/konto", { cookie, method: "PATCH", json: { name: "" } });
    expect((await (await call("/api/me", { cookie })).json()).user.username).toBe("admin");
  });

  test("alle anderen Geräte abmelden, Kunden haben keinen Team-Namen", async () => {
    const mails = sent.length;
    await call("/api/auth/link", { json: { email: "konto@example.com", lang: "en" } });
    await Bun.sleep(100);
    const mail = sent.slice(mails).find((m) => m.to === "konto@example.com")!;
    expect(mail.subject).toBe("Sign in to Acme support");
    const k = cookieOf(await call("/api/auth/redeem", { json: { code: mail.text.match(/#code=([\w-]+)/)![1]! } }));
    expect(await (await call("/api/konto", { cookie: k })).json()).toMatchObject({ email: "konto@example.com", role: null, devices: 1 });
    expect((await call("/api/konto", { cookie: k, method: "PATCH", json: { name: "Chef" } })).status).toBe(403);

    const a = (await login()).cookie;
    const b = (await login()).cookie;
    expect((await (await call("/api/konto", { cookie: a })).json()).devices).toBeGreaterThan(1);
    expect((await call("/api/konto/andere-abmelden", { cookie: a, json: {} })).status).toBe(200);
    expect((await (await call("/api/konto", { cookie: a })).json()).devices).toBe(1);
    expect((await call("/api/konto", { cookie: b })).status).toBe(401);
    // other people stay signed in
    expect((await call("/api/konto", { cookie: k })).status).toBe(200);
  });
});
