import { getArticle, isLang, listArticles, searchArticles, type Lang } from "./articles";
import { COOKIE, createSession, deleteOtherSessions, deleteSession, getUser, readCookie, redeemAdminKey, redeemLoginLink, requestLoginLink, sameOrigin, sessionCookie, sessionCount, setDisplayName, signInEmail, withRole, type User } from "./auth";
import { config } from "./config";
import { safeEqual } from "./crypto";
import { sql } from "./db";
import { toDiscord } from "./discord/bot";
import { body, err, isUuid, json } from "./http-util";
import { feedbackStats, MAX_COMMENT, saveFeedback } from "./feedback";
import { filesOf, parseFiles, saveFiles, serveFile, type FileInfo } from "./files";
import { handleInboundMail } from "./inbound";
import { callback as oauthCallback, clearStateCookie, loginProviders, OAUTH_COOKIE, startUrl as oauthStart } from "./oauth";
import { deleteSnippet, listSnippets, saveSnippet } from "./snippets";
import { allCategories, isKnownCategory, orderCategories, pickCategory, saveCategory, setCategoryActive } from "./categories";
import { isPriority, saveSla, setPriority, slaOf, slaSettings } from "./sla";
import { statusInfo } from "./status";
import { isTheme, saveTheme } from "./themes";
import { allowed, isRole, listTeam, removeMember, saveMember } from "./team";
import { checkFormToken, clientIp, countLinks, Limiter, MAX_LINKS, newFormToken } from "./spam";
import {
  addMessage, adminList, cleanBody, counts, createTicket, getTicket, looksLikeEmail, MAX_NAME, MAX_SUBJECT,
  messagesOf, notifyAdmins, notifyCustomer, oneLine, recentFrom, recentMessages, sendConfirmation, setStatus, STATUSES,
  ticketByAccess, ticketsOfEmail, type Status, type Ticket,
} from "./tickets";

// Limits for "Report a problem" without sign-in (see spam.ts)
const perIp = new Limiter(Number(process.env.SUPPORT_IP_LIMIT) || 5, 60 * 60 * 1000);
const anonGlobal = new Limiter(60, 60 * 60 * 1000);
// Sign-in links for the team: per connection and per address
const loginPerIp = new Limiter(10, 60 * 60 * 1000);
// Redeeming a link or key: guessing is pointless (keys are 256 bit), the limit only slows down hammering
const redeemPerIp = new Limiter(60, 60 * 60 * 1000);
const loginPerMail = new Limiter(5, 60 * 60 * 1000);
// Status of the requests on this device (start page, "My requests"): cheap, only stops floods
const statePerIp = new Limiter(600, 60 * 60 * 1000);
// "Did this help?": per connection
const feedbackPerIp = new Limiter(30, 60 * 60 * 1000);
const MAX_WEB_TICKETS_PER_EMAIL = 3;
const MAX_REPLIES_PER_DAY = 30;
/** attachments per request, all replies together */
const MAX_FILES_PER_TICKET = 15;

const langOf = (url: URL): Lang => {
  const l = url.searchParams.get("lang");
  return isLang(l) ? l : "de";
};

/** what customers see of a request (no internal fields) */
function publicTicket(t: Ticket) {
  return {
    id: t.id,
    number: t.number,
    subject: t.subject,
    category: t.category,
    status: t.status,
    source: t.source,
    email: t.email,
    createdAt: t.created_at,
    updatedAt: t.updated_at,
  };
}

const fileList = (files: Map<string, FileInfo[]>, messageId: string) =>
  (files.get(messageId) ?? []).map((f) => ({ url: `/api/dateien/${f.key}`, name: f.name, type: f.type, size: f.size }));

const publicMessages = async (t: Ticket) => {
  const files = await filesOf(t.id);
  return (await messagesOf(t.id, false)).map((m) => ({
    id: m.id,
    author: m.author,
    // Support answers only show "Support", not who exactly
    name: m.author === "support" ? "" : m.author_name,
    body: m.body,
    via: m.via,
    createdAt: m.created_at,
    files: fileList(files, m.id),
  }));
};

function cleanMeta(raw: unknown, lang: Lang) {
  const m = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const s = (v: unknown, max: number) => (typeof v === "string" ? oneLine(v, max) : undefined);
  return { app: s(m.app, 20), build: s(m.build, 20), page: s(m.page, 300), lang };
}

const isStatus = (v: unknown): v is Status => typeof v === "string" && (STATUSES as readonly string[]).includes(v);

export async function handleApi(req: Request, url: URL, directIp: string | null): Promise<Response> {
  const path = url.pathname;
  const method = req.method;

  if (path === "/api/health") return json({ ok: true, commit: (process.env.GIT_SHA || "unknown").slice(0, 7) });

  // ---------- server to server (Cloudflare worker), key INTERN_SECRET, no Origin ----------

  // Mail to the support address (forwarded by the worker). 2xx = accepted; keepCopy = the worker also forwards it to the operator.
  if (path === "/api/intern/mail" && method === "POST") {
    if (!safeEqual(config.internSecret, req.headers.get("authorization"))) return err("Falscher Schlüssel.", 401);
    const data = await body<{ email?: unknown; from?: unknown; dmarc?: unknown; headerFrom?: unknown }>(req, 40_000_000);
    if (typeof data?.email !== "string" || !data.email) return err("Mail fehlt.", 400);
    // dmarc/headerFrom: the worker's check of the From sender
    // field `dmarc` missing = not stated (falls back to the envelope), null = checked but inconclusive
    const auth = "dmarc" in data
      ? {
          dmarc: typeof data.dmarc === "string" ? data.dmarc.slice(0, 16) : null,
          headerFrom: typeof data.headerFrom === "string" ? data.headerFrom.slice(0, 254) : null,
        }
      : null;
    const r = await handleInboundMail(data.email, typeof data.from === "string" ? data.from : "", auth);
    if (r.action === "ignored") {
      console.info("support: Mail nicht angenommen:", r.reason);
      return json({ ok: true, action: "ignored", reason: r.reason, keepCopy: true });
    }
    return json({ ok: true, action: r.action, number: r.ticket.number, keepCopy: r.keepCopy });
  }

  // Sign in with Google, GitHub or OIDC (GET, protected by the state cookie instead of Origin)
  const om = path.match(/^\/api\/auth\/oauth\/(google|github|oidc)\/(start|callback)$/);
  if (om && method === "GET") {
    const fail = (code: string) =>
      new Response(null, { status: 302, headers: [["location", `/anmelden#fehler=${code}`], ["set-cookie", clearStateCookie()], ["cache-control", "no-store"]] });
    if (!redeemPerIp.take(clientIp(req, directIp))) return fail("zu-viele");
    if (om[2] === "start") {
      const s = await oauthStart(om[1]!).catch((e) => {
        console.error("support: Anmelde-Anbieter nicht erreichbar", e instanceof Error ? e.message : e);
        return "fehler" as const;
      });
      if (s === "fehler") return fail("fehler");
      if (!s) return fail("ungueltig");
      return new Response(null, { status: 302, headers: { location: s.location, "set-cookie": s.cookie, "cache-control": "no-store" } });
    }
    const r = await oauthCallback(om[1]!, url, readCookie(req.headers.get("cookie"), OAUTH_COOKIE));
    if ("error" in r) return fail(r.error);
    const user = await signInEmail(r.email);
    if (!user) return fail("kein-zugang");
    const token = await createSession(user.id);
    return new Response(null, {
      status: 302,
      headers: [
        // the web app goes on to the inbox or the own requests, or back to the page that asked for the sign-in
        ["location", "/anmelden#angemeldet"],
        ["set-cookie", sessionCookie(token, config.sessionMs)],
        ["set-cookie", clearStateCookie()],
        ["cache-control", "no-store"],
      ],
    });
  }

  // Changes only from our own site (CSRF)
  if (method !== "GET" && method !== "HEAD" && !sameOrigin(req)) return err("Nicht erlaubt.", 403);

  // ---------- sign-in ----------

  // Sign-in link by mail. Always the same answer, whether or not the address is on the team.
  if (path === "/api/auth/link" && method === "POST") {
    const data = await body<{ email?: unknown; lang?: unknown }>(req, 2_000);
    const email = typeof data?.email === "string" ? data.email.trim().toLowerCase() : "";
    if (!looksLikeEmail(email)) return err("Bitte eine gültige Mail-Adresse eingeben.", 400);
    if (!loginPerIp.take(clientIp(req, directIp)) || !loginPerMail.take(email)) return err("Zu viele Versuche. Bitte in einer Stunde noch einmal.", 429);
    await requestLoginLink(email, data?.lang === "en");
    return json({ ok: true });
  }

  if (path === "/api/auth/redeem" && method === "POST") {
    const data = await body<{ code?: unknown }>(req, 10_000);
    if (typeof data?.code !== "string") return err("Code fehlt.", 400);
    if (!redeemPerIp.take(clientIp(req, directIp))) return err("Zu viele Versuche. Bitte in einer Stunde noch einmal.", 429);
    const admin = await redeemLoginLink(data.code);
    if (!admin) return err("Der Link gilt nicht mehr. Bitte einen neuen anfordern.", 401);
    const token = await createSession(admin.id);
    return json(withRole(admin), 200, { "set-cookie": sessionCookie(token, config.sessionMs) });
  }

  // Emergency access with the key from .env
  if (path === "/api/auth/schluessel" && method === "POST") {
    const data = await body<{ key?: unknown }>(req, 2_000);
    if (!redeemPerIp.take(clientIp(req, directIp))) return err("Zu viele Versuche. Bitte in einer Stunde noch einmal.", 429);
    const admin = typeof data?.key === "string" ? await redeemAdminKey(data.key.trim()) : null;
    if (!admin) return err("Schlüssel gilt nicht.", 401);
    const token = await createSession(admin.id);
    return json(withRole(admin), 200, { "set-cookie": sessionCookie(token, config.sessionMs) });
  }

  if (path === "/api/auth/logout" && method === "POST") {
    const token = readCookie(req.headers.get("cookie"), COOKIE);
    if (token) await deleteSession(token);
    return json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0) });
  }

  // ---------- public ----------

  if (path === "/api/config" && method === "GET") {
    return json({ productName: config.productName, productDescription: config.productDescription, statusUrl: config.statusUrl, imprintUrl: config.imprintUrl, privacyUrl: config.privacyUrl, sourceUrl: config.sourceUrl, appUrl: config.appUrl, supportEmail: config.supportEmail, loginProviders: loginProviders() });
  }

  // Categories: the report form shows only visible ones, requests also need the names of hidden ones
  if (path === "/api/kategorien" && method === "GET") return json((await allCategories()).map(({ id, de, en, active }) => ({ id, de, en, active })));

  if (path === "/api/artikel" && method === "GET") return json(await listArticles(langOf(url)));
  const am = path.match(/^\/api\/artikel\/([^/]+)$/);
  if (am && method === "GET") {
    const a = await getArticle(am[1]!, langOf(url));
    if (!a) return err("Artikel gibt es nicht.", 404);
    return json({ slug: a.slug, lang: a.lang, title: a.title, description: a.description, group: a.group, html: a.html, toc: a.toc });
  }
  // Outage banner (your own status page)
  if (path === "/api/status" && method === "GET") return json({ ...(await statusInfo()), url: config.statusUrl });

  // Attachment of a request: the address itself is the key (it only appears in requests you may see)
  if (path.startsWith("/api/dateien/") && method === "GET") return serveFile(path.slice(13));
  if (path === "/api/suche" && method === "GET") {
    const q = (url.searchParams.get("q") ?? "").slice(0, 200);
    // locker=1: for whole sentences, filler words do not count, some of the words are enough
    return json(await searchArticles(q, langOf(url), 12, url.searchParams.get("locker") === "1"));
  }

  const user = await getUser(req);

  if (path === "/api/me" && method === "GET") return json({ user: user ? withRole(user) : null });

  // "Did this help?" (no sign-in, only a count + optional comment, no IP in the database)
  const fm = path.match(/^\/api\/artikel\/([^/]+)\/feedback$/);
  if (fm && method === "POST") {
    const data = await body<{ helpful?: unknown; comment?: unknown; lang?: unknown }>(req, 5_000);
    if (typeof data?.helpful !== "boolean") return err("Antwort fehlt.", 400);
    const lang: Lang = isLang(data.lang) ? data.lang : "de";
    if (!(await getArticle(fm[1]!, lang))) return err("Artikel gibt es nicht.", 404);
    if (!feedbackPerIp.take(clientIp(req, directIp))) return err("Danke, das reicht für heute.", 429);
    const comment = typeof data.comment === "string" ? cleanBody(data.comment).slice(0, MAX_COMMENT) : "";
    await saveFeedback(fm[1]!, lang, data.helpful, data.helpful ? "" : comment);
    return json({ ok: true });
  }

  // Form token (spam protection), only needed without sign-in
  if (path === "/api/formular" && method === "GET") return json({ token: newFormToken() });

  // Create a request (with or without sign-in)
  if (path === "/api/anfragen" && method === "POST") return createFromWeb(req, directIp);

  // Without an account: read and answer a request through the personal link
  if (path === "/api/anfrage/lesen" && method === "POST") {
    const data = await body<{ token?: unknown }>(req, 1_000);
    const t = typeof data?.token === "string" ? await ticketByAccess(data.token) : null;
    if (!t) return err("Dieser Link gilt nicht. Bitte prüfe, ob er vollständig ist.", 404);
    return json({ ticket: publicTicket(t), messages: await publicMessages(t) });
  }
  if (path === "/api/anfrage/antworten" && method === "POST") {
    const data = await body<{ token?: unknown; body?: unknown; files?: unknown }>(req, 15_000_000);
    if (!data) return err("Nachricht oder Anhänge sind zu groß.", 413);
    const t = typeof data.token === "string" ? await ticketByAccess(data.token) : null;
    if (!t) return err("Dieser Link gilt nicht. Bitte prüfe, ob er vollständig ist.", 404);
    return customerReply(t, t.name || t.email, data.body, data.files);
  }
  // The person marks their own request as solved
  if (path === "/api/anfrage/erledigt" && method === "POST") {
    const data = await body<{ token?: unknown }>(req, 1_000);
    const t = typeof data?.token === "string" ? await ticketByAccess(data.token) : null;
    if (!t) return err("Dieser Link gilt nicht. Bitte prüfe, ob er vollständig ist.", 404);
    return customerDone(t);
  }
  // Current status for the personal links saved on this device. Unknown links come back as null.
  if (path === "/api/anfrage/stand" && method === "POST") {
    if (!statePerIp.take(clientIp(req, directIp))) return err("Zu viele Versuche. Bitte in einer Stunde noch einmal.", 429);
    const data = await body<{ tokens?: unknown }>(req, 10_000);
    const tokens = Array.isArray(data?.tokens) ? data.tokens.slice(0, 50) : [];
    const list = await Promise.all(tokens.map((x) => (typeof x === "string" ? ticketByAccess(x) : null)));
    return json({ tickets: list.map((t) => (t ? { id: t.id, number: t.number, subject: t.subject, status: t.status, updatedAt: t.updated_at } : null)) });
  }

  // ---------- signed in ----------
  if (!user) return err("Nicht angemeldet.", 401);

  // Account: who am I, where am I signed in. The team can choose a name (customers never see it).
  if (path === "/api/konto" && method === "GET") {
    return json({ email: user.email, name: user.username, role: user.role, devices: await sessionCount(user.id) });
  }
  if (path === "/api/konto" && method === "PATCH") {
    if (!user.role) return err("Nur für den Support.", 403);
    const data = await body<{ name?: unknown }>(req, 2_000);
    if (typeof data?.name !== "string") return err("Bitte einen Namen eingeben.", 400);
    await setDisplayName(user.id, oneLine(data.name, MAX_NAME));
    return json({ ok: true });
  }
  if (path === "/api/konto/andere-abmelden" && method === "POST") {
    await deleteOtherSessions(user.id, req);
    return json({ ok: true });
  }

  // Customers (and the team) only see requests with their own mail address here
  if (path === "/api/meine/anfragen" && method === "GET") {
    return json({ tickets: (await ticketsOfEmail(user.email)).map(publicTicket) });
  }
  if ((path === "/api/meine/lesen" || path === "/api/meine/antworten" || path === "/api/meine/erledigt") && method === "POST") {
    const data = await body<{ id?: unknown; body?: unknown; files?: unknown }>(req, 15_000_000);
    const t = isUuid(data?.id) ? await getTicket(data.id) : null;
    if (!t || t.email.toLowerCase() !== user.email.toLowerCase()) return err("Anfrage gibt es nicht.", 404);
    if (path === "/api/meine/antworten") return customerReply(t, t.name || t.email, data?.body, data?.files);
    if (path === "/api/meine/erledigt") return customerDone(t);
    return json({ ticket: publicTicket(t), messages: await publicMessages(t) });
  }

  // team only from here on
  if (path.startsWith("/api/admin/")) {
    if (!user.role) return err("Nur für den Support.", 403);
    if (!allowed(user.role, method, path)) return err("Dafür fehlt dir die Berechtigung.", 403);
    return handleAdmin(req, url, user);
  }

  return err("Nicht gefunden.", 404);
}

async function createFromWeb(req: Request, directIp: string | null): Promise<Response> {
  // with attachments (base64) up to about 14 MB
  const data = await body<Record<string, unknown>>(req, 15_000_000);
  if (!data) return err("Nachricht oder Anhänge sind zu groß.", 413);
  const lang: Lang = isLang(data.lang) ? data.lang : "de";
  const subject = typeof data.subject === "string" ? oneLine(data.subject, MAX_SUBJECT) : "";
  const text = typeof data.body === "string" ? cleanBody(data.body) : "";
  const category = await pickCategory(data.category);
  if (subject.length < 3) return err("Bitte einen Betreff eingeben (mindestens 3 Zeichen).", 400);
  if (text.length < 10) return err("Bitte beschreibe das Problem etwas genauer (mindestens 10 Zeichen).", 400);
  const meta = cleanMeta(data.meta, lang);
  const parsed = parseFiles(data.files);
  if ("error" in parsed) return err(parsed.error, 400);
  const files = parsed.files;

  // Spam protection
  const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
  const name = typeof data.name === "string" ? oneLine(data.name, MAX_NAME) : "";
  if (!looksLikeEmail(email)) return err("Bitte eine gültige Mail-Adresse eingeben. Dorthin kommt die Antwort.", 400);
  if (email === config.supportEmail.toLowerCase()) return err("Bitte deine eigene Mail-Adresse eingeben.", 400);
  // Honeypot: people do not see this field. Pretend it worked (bots learn nothing).
  if (typeof data.website === "string" && data.website.trim()) {
    console.info("support: Honigtopf ausgelöst");
    return json({ id: null, number: null, access: null });
  }
  const bad = checkFormToken(data.form);
  if (bad) {
    console.info("support: Formular-Schein abgelehnt:", bad);
    return err(bad === "zu schnell" ? "Das ging sehr schnell. Bitte kurz warten und noch einmal senden." : "Seite bitte neu laden und noch einmal senden.", 400);
  }
  if (countLinks(`${subject} ${text}`) > MAX_LINKS) return err(`Bitte höchstens ${MAX_LINKS} Links.`, 400);
  if (!perIp.take(clientIp(req, directIp))) return err("Zu viele Anfragen von diesem Anschluss. Bitte in einer Stunde noch einmal.", 429);
  if ((await recentFrom(email, "web")) >= MAX_WEB_TICKETS_PER_EMAIL) return err("Von dieser Adresse kamen heute schon mehrere Anfragen. Bitte warte auf unsere Antwort.", 429);
  if (!anonGlobal.take("alle")) return err("Gerade kommen sehr viele Anfragen. Bitte später noch einmal.", 429);

  const { ticket, accessToken, messageId } = await createTicket({ userId: null, email, name, subject, category, body: text, source: "web", meta, accessLink: true });
  await saveFiles(ticket.id, messageId, files);
  const mailed = await sendConfirmation(ticket, accessToken!);
  void notifyAdmins(ticket, text, true, files.length);
  return json({ id: ticket.id, number: ticket.number, access: accessToken, mailed });
}

async function customerReply(t: Ticket, name: string, raw: unknown, rawFiles?: unknown): Promise<Response> {
  const text = typeof raw === "string" ? cleanBody(raw) : "";
  if (!text) return err("Bitte etwas schreiben.", 400);
  if ((await recentMessages(t.id)) >= MAX_REPLIES_PER_DAY) return err("Heute schon sehr viele Nachrichten. Bitte morgen wieder.", 429);
  if (countLinks(text) > MAX_LINKS) return err(`Bitte höchstens ${MAX_LINKS} Links.`, 400);
  const parsed = parseFiles(rawFiles);
  if ("error" in parsed) return err(parsed.error, 400);
  if (parsed.files.length) {
    const have = [...(await filesOf(t.id)).values()].reduce((n, l) => n + l.length, 0);
    if (have + parsed.files.length > MAX_FILES_PER_TICKET) return err("Diese Anfrage hat schon sehr viele Anhänge. Bitte ohne Anhang senden.", 400);
  }
  const { id, status } = await addMessage(t, { author: "customer", userId: null, authorName: name, body: text, via: "web" });
  await saveFiles(t.id, id, parsed.files);
  void notifyAdmins(t, text, false, parsed.files.length);
  return json({ ok: true, status, messages: await publicMessages((await getTicket(t.id))!) });
}

/** The person says "solved": a line in the history, status closed (stops the SLA clock). Writing again reopens it. */
async function customerDone(t: Ticket): Promise<Response> {
  if (t.status !== "closed") {
    await addMessage(t, { author: "system", userId: null, authorName: "", body: "Vom Nutzer als erledigt markiert.", via: "web", status: "closed" });
    if (t.source === "discord") void toDiscord(t, { close: true });
  }
  return json({ ok: true, status: "closed" satisfies Status, messages: await publicMessages(t) });
}

async function handleAdmin(req: Request, url: URL, user: User): Promise<Response> {
  const path = url.pathname;
  const method = req.method;

  // Team and roles (admins only, see allowed() in team.ts)
  if (path === "/api/admin/team" && method === "GET") return json(await listTeam());
  if ((path === "/api/admin/team" || path === "/api/admin/team/entfernen") && method === "POST") {
    const data = await body<{ email?: unknown; role?: unknown }>(req, 2_000);
    const email = typeof data?.email === "string" ? data.email.trim().toLowerCase() : "";
    if (!looksLikeEmail(email)) return err("Bitte eine gültige Mail-Adresse eingeben.", 400);
    if (path.endsWith("/entfernen")) {
      const e = await removeMember(email);
      return e ? err(e, 400) : json({ ok: true });
    }
    if (!isRole(data?.role)) return err("Diese Rolle gibt es nicht.", 400);
    const e = await saveMember(email, data.role);
    return e ? err(e, 400) : json({ ok: true });
  }

  // SLA: everyone on the team may view it, only admins may change it
  if (path === "/api/admin/sla" && method === "GET") return json(await slaSettings());
  if (path === "/api/admin/sla" && method === "POST") {
    const r = await saveSla(await body(req, 5_000));
    return "error" in r ? err(r.error, 400) : json(r.settings);
  }

  // Look: color theme for everyone
  if (path === "/api/admin/aussehen" && method === "POST") {
    const data = await body<{ theme?: unknown }>(req, 1_000);
    if (!isTheme(data?.theme)) return err("Dieses Thema gibt es nicht.", 400);
    await saveTheme(data.theme);
    return json({ theme: data.theme });
  }

  // Categories ("Topic" in the form)
  if (path === "/api/admin/kategorien" && method === "GET") {
    const counts = (await sql`SELECT category, count(*)::int AS n FROM support.tickets GROUP BY category`) as { category: string; n: number }[];
    const n = new Map(counts.map((c) => [c.category, c.n]));
    return json((await allCategories()).map((c) => ({ ...c, tickets: n.get(c.id) ?? 0 })));
  }
  if (path === "/api/admin/kategorien" && method === "POST") {
    const r = await saveCategory(await body(req, 2_000));
    return "error" in r ? err(r.error, 400) : json(r.category);
  }
  if (path === "/api/admin/kategorien/reihenfolge" && method === "POST") {
    const data = await body<{ ids?: unknown }>(req, 5_000);
    const e = await orderCategories(data?.ids);
    return e ? err(e, 400) : json({ ok: true });
  }
  const km = path.match(/^\/api\/admin\/kategorien\/([\w-]{1,40})$/);
  if (km && method === "PATCH") {
    const data = await body<{ active?: unknown }>(req, 1_000);
    if (typeof data?.active !== "boolean") return err("active fehlt.", 400);
    const e = await setCategoryActive(km[1]!, data.active);
    return e ? err(e, 400) : json({ ok: true });
  }

  // Canned replies
  if (path === "/api/admin/bausteine" && method === "GET") return json(await listSnippets());
  if (path === "/api/admin/bausteine" && method === "POST") {
    const r = await saveSnippet(await body(req, 50_000));
    return "error" in r ? err(r.error, 400) : json(r.snippet);
  }
  const sm = path.match(/^\/api\/admin\/bausteine\/([^/]+)$/);
  if (sm && method === "DELETE") {
    if (!isUuid(sm[1])) return err("Textbaustein gibt es nicht.", 404);
    await deleteSnippet(sm[1]);
    return json({ ok: true });
  }

  // "Did this help?": counts per article + comments
  if (path === "/api/admin/artikel-feedback" && method === "GET") {
    const titles = new Map((await listArticles(langOf(url))).map((a) => [a.slug, a.title]));
    const stats = await feedbackStats();
    return json({
      perArticle: stats.perArticle.map((r) => ({ ...r, title: titles.get(r.slug) ?? r.slug })),
      comments: stats.comments.map((c) => ({ ...c, title: titles.get(c.slug) ?? c.slug })),
    });
  }

  if (path === "/api/admin/anfragen" && method === "GET") {
    const s = url.searchParams.get("status") ?? "open";
    const status = s === "all" || isStatus(s) ? s : "open";
    const rows = await adminList(status, (url.searchParams.get("q") ?? "").slice(0, 100));
    return json({
      counts: await counts(),
      tickets: (rows as Record<string, unknown>[]).map((r) => ({
        id: r.id,
        number: r.number,
        subject: r.subject,
        category: r.category,
        status: r.status,
        priority: r.priority,
        due: r.due,
        source: r.source,
        email: r.email,
        name: r.name,
        messages: r.messages,
        preview: r.preview,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
    });
  }

  const m = path.match(/^\/api\/admin\/anfragen\/([^/]+)(\/antworten)?$/);
  if (!m || !isUuid(m[1])) return err("Nicht gefunden.", 404);
  const t = await getTicket(m[1]);
  if (!t) return err("Anfrage gibt es nicht.", 404);

  if (!m[2] && method === "GET") {
    const files = await filesOf(t.id);
    const messages = (await messagesOf(t.id, true)).map((x) => ({
      id: x.id,
      author: x.author,
      name: x.author_name,
      body: x.body,
      via: x.via,
      createdAt: x.created_at,
      files: fileList(files, x.id),
    }));
    return json({ ticket: { ...publicTicket(t), name: t.name, meta: t.meta, priority: t.priority, sla: slaOf(t, await slaSettings()) }, messages });
  }

  if (m[2] && method === "POST") {
    const data = await body<{ body?: unknown; note?: unknown; close?: unknown }>(req, 100_000);
    const text = typeof data?.body === "string" ? cleanBody(data.body) : "";
    if (!text) return err("Bitte etwas schreiben.", 400);
    const authorName = user.username;
    if (data?.note === true) {
      await addMessage(t, { author: "note", userId: user.id, authorName, body: text, via: "web" });
      return json({ ok: true, notified: false });
    }
    const { status } = await addMessage(t, {
      author: "support",
      userId: user.id,
      authorName,
      body: text,
      via: "web",
      status: data?.close === true ? "closed" : "answered",
    });
    // from Discord: answer goes to the thread, otherwise by mail
    const notified =
      t.source === "discord"
        ? await toDiscord(t, { text, close: status === "closed", wasClosed: t.status === "closed" })
        : await notifyCustomer(t, text);
    return json({ ok: true, status, notified });
  }

  if (!m[2] && method === "PATCH") {
    const data = await body<{ status?: unknown; category?: unknown; priority?: unknown }>(req, 1_000);
    if (isStatus(data?.status) && data.status !== t.status) {
      // finished or reopened without an answer: a line in the history, both sides see what happened
      const line = data.status === "closed" ? "Vom Support als erledigt markiert." : t.status === "closed" ? "Vom Support wieder geöffnet." : null;
      if (line) await addMessage(t, { author: "system", userId: user.id, authorName: "", body: line, via: "web", status: data.status });
      else await setStatus(t.id, data.status);
      // from Discord: closing also closes the thread, reopening opens it
      if (data.status === "closed") void toDiscord(t, { close: true });
      if (t.status === "closed") void toDiscord(t, { reopen: true });
    }
    if (isPriority(data?.priority)) await setPriority(t.id, data.priority);
    if (await isKnownCategory(data?.category)) await sql`UPDATE support.tickets SET category = ${data!.category as string} WHERE id = ${t.id}`;
    return json({ ok: true });
  }

  // Spam: delete completely
  if (!m[2] && method === "DELETE") {
    // from Discord: close the thread there (first, because the thread ID is gone afterwards)
    if (t.status !== "closed") await toDiscord(t, { close: true });
    await sql`DELETE FROM support.tickets WHERE id = ${t.id}`;
    return json({ ok: true });
  }

  return err("Nicht gefunden.", 404);
}
