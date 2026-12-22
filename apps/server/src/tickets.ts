// Requests (tickets): create, read, answer, status. Notifications to support and customers.
import { config } from "./config";
import { randomToken, sha256 } from "./crypto";
import type { SQL } from "bun";
import { sql } from "./db";
import { blindIndex, currentVersion, decryptField, encryptField } from "./datacrypt";
import { sendMail } from "./mail";
import { mailHtml } from "./mailhtml";
import { nextDue, slaOf, slaSettings, type Priority } from "./sla";
import { notifyList } from "./team";

export const STATUSES = ["open", "answered", "closed"] as const;
export type Status = (typeof STATUSES)[number];
/** system = notice from the app, not a person */
export type Author = "customer" | "support" | "note" | "system";
/** where the request came from / how a message arrived */
export type Source = "web" | "mail" | "discord";

export const MAX_SUBJECT = 150;
export const MAX_BODY = 20_000;
export const MAX_NAME = 80;

export interface Ticket {
  id: string;
  number: number;
  user_id: string | null;
  email: string;
  name: string;
  subject: string;
  /** ID from support.categories (categories.ts) */
  category: string;
  status: Status;
  /** priority and clock for the deadlines (sla.ts) */
  priority: Priority;
  first_reply_at: Date | null;
  /** since when the clock has been stopped (not open), null = running */
  paused_at: Date | null;
  /** earlier pauses [from, to] */
  pauses: [string, string][];
  source: Source;
  meta: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

export interface Message {
  id: string;
  author: Author;
  author_name: string;
  body: string;
  via: Source;
  created_at: Date;
}

const EMAIL_RE = /^[^\s@<>()",;:\\[\]]+@[^\s@<>()",;:\\[\]]+\.[^\s@<>()",;:\\[\]]+$/;
export const looksLikeEmail = (s: string) => s.length <= 254 && EMAIL_RE.test(s);

/** single line (subject, name): no line breaks or control characters */
export const oneLine = (s: string, max: number) =>
  s.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** text: lines stay, control characters and NUL are removed, at most 3 blank lines in a row */
export const cleanBody = (s: string) =>
  s
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim()
    .slice(0, MAX_BODY);

export const tag = (n: number) => `[#${n}]`;
/** database row → request with readable fields (enc_v 0 = still plaintext from before encryption) */
export function toTicket(r: Record<string, unknown>): Ticket {
  const { enc_v, ...t } = r as unknown as Ticket & { enc_v: number };
  if (enc_v > 0) {
    t.email = decryptField(t.email, `tickets:${t.id}:email`);
    t.name = decryptField(t.name, `tickets:${t.id}:name`);
    t.subject = decryptField(t.subject, `tickets:${t.id}:subject`);
  }
  return t;
}

const toMessage = (r: Record<string, unknown>): Message => {
  const { enc_v, ...m } = r as unknown as Message & { enc_v: number };
  if (enc_v > 0) {
    m.body = decryptField(m.body, `messages:${m.id}:body`);
    m.author_name = decryptField(m.author_name, `messages:${m.id}:author_name`);
  }
  return m;
};

const accessUrl = (token: string) => `${config.publicUrl}/anfrage#${token}`;
const isEn = (t: Ticket) => t.meta?.lang === "en";

export async function createTicket(p: {
  userId: string | null;
  email: string;
  name: string;
  subject: string;
  /** ID from support.categories (categories.ts) */
  category: string;
  body: string;
  source: Source;
  meta?: Record<string, unknown>;
  /** personal link for people without sign-in */
  accessLink?: boolean;
}): Promise<{ ticket: Ticket; accessToken: string | null; messageId: string }> {
  const id = crypto.randomUUID();
  const messageId = crypto.randomUUID();
  const accessToken = p.accessLink ? randomToken() : null;
  const [ticket] = (await sql.begin(async (tx) => {
    const rows = await tx`
      INSERT INTO support.tickets (id, user_id, email, name, subject, category, source, access_hash, meta, enc_v, email_idx)
      VALUES (${id}, ${p.userId}, ${encryptField(p.email.toLowerCase(), `tickets:${id}:email`)}, ${encryptField(p.name, `tickets:${id}:name`)},
              ${encryptField(p.subject, `tickets:${id}:subject`)}, ${p.category}, ${p.source},
              ${accessToken ? sha256(accessToken) : null}, ${p.meta ?? {}}, ${currentVersion()}, ${blindIndex(p.email)})
      RETURNING id, number::int AS number, user_id, email, name, subject, category, status, priority, first_reply_at, paused_at, pauses, source, meta, created_at, updated_at, enc_v`;
    await tx`
      INSERT INTO support.messages (id, ticket_id, author, user_id, author_name, body, via, enc_v)
      VALUES (${messageId}, ${id}, 'customer', ${p.userId}, ${encryptField(p.name, `messages:${messageId}:author_name`)},
              ${encryptField(p.body, `messages:${messageId}:body`)}, ${p.source}, ${currentVersion()})`;
    return rows;
  })) as Record<string, unknown>[];
  return { ticket: toTicket(ticket!), accessToken, messageId };
}

export async function getTicket(id: string): Promise<Ticket | null> {
  const [t] = await sql`SELECT id, number::int AS number, user_id, email, name, subject, category, status, priority, first_reply_at, paused_at, pauses, source, meta, created_at, updated_at, enc_v FROM support.tickets WHERE id = ${id}`;
  return t ? toTicket(t as Record<string, unknown>) : null;
}

export async function ticketByNumber(n: number): Promise<Ticket | null> {
  const [t] = await sql`SELECT id, number::int AS number, user_id, email, name, subject, category, status, priority, first_reply_at, paused_at, pauses, source, meta, created_at, updated_at, enc_v FROM support.tickets WHERE number = ${n}`;
  return t ? toTicket(t as Record<string, unknown>) : null;
}

export async function ticketByAccess(token: string): Promise<Ticket | null> {
  if (!token || token.length > 100) return null;
  const [t] = await sql`SELECT id, number::int AS number, user_id, email, name, subject, category, status, priority, first_reply_at, paused_at, pauses, source, meta, created_at, updated_at, enc_v FROM support.tickets WHERE access_hash = ${sha256(token)}`;
  return t ? toTicket(t as Record<string, unknown>) : null;
}

/** all requests of a mail address (for signed-in customers), latest activity first */
export async function ticketsOfEmail(email: string): Promise<Ticket[]> {
  const rows = await sql`SELECT id, number::int AS number, user_id, email, name, subject, category, status, priority, first_reply_at, paused_at, pauses, source, meta, created_at, updated_at, enc_v FROM support.tickets WHERE email_idx = ${blindIndex(email)} ORDER BY updated_at DESC LIMIT 200`;
  return (rows as Record<string, unknown>[]).map(toTicket);
}

/** Message history. Internal notes only for support. */
export async function messagesOf(ticketId: string, withNotes: boolean): Promise<Message[]> {
  const rows = await sql`
    SELECT id, author, author_name, body, via, created_at, enc_v FROM support.messages
    WHERE ticket_id = ${ticketId} AND (${withNotes} OR author <> 'note')
    ORDER BY created_at, id`;
  return (rows as Record<string, unknown>[]).map(toMessage);
}

/** List for support: by status, optional search (number, subject, address, name). The fields are encrypted, so the search runs in memory. */
export async function adminList(status: Status | "all", q: string) {
  const query = q.trim().toLowerCase();
  const num = /^#?\d{1,10}$/.test(query) ? Number(query.replace("#", "")) : null;
  const rows = (await sql`
    SELECT t.id, t.number::int AS number, t.subject, t.category, t.status, t.priority, t.first_reply_at, t.paused_at, t.pauses, t.source, t.email, t.name, t.user_id,
      u.username, t.created_at, t.updated_at, t.enc_v,
      (SELECT count(*)::int FROM support.messages m WHERE m.ticket_id = t.id AND m.author <> 'note') AS messages
    FROM support.tickets t LEFT JOIN support.users u ON u.id = t.user_id
    WHERE (${status} = 'all' OR t.status = ${status})
    ORDER BY (t.status = 'open') DESC, t.updated_at DESC LIMIT 2000`) as Record<string, unknown>[];
  const out = rows.map((r) => ({ ...toTicket(r), username: r.username as string | null, messages: r.messages as number }));
  const hit = query
    ? out.filter((t) => t.number === num || [t.subject, t.email, t.name].some((v) => String(v).toLowerCase().includes(query)))
    : out;
  // with SLA: open requests by deadline, most urgent first (the rest stays ordered by last change)
  const settings = await slaSettings();
  const withDue = hit.map((t) => ({ ...t, due: t.status === "open" ? nextDue(slaOf(t, settings)) : null }));
  if (settings.enabled) {
    const rank = (t: (typeof withDue)[number]) => t.due?.dueAt?.getTime() ?? (t.status === "open" ? 8e15 : 9e15);
    withDue.sort((a, b) => rank(a) - rank(b));
  }
  const shown = withDue.slice(0, 300);
  if (!shown.length) return [];
  // last message of each request as a preview
  const prev = (await sql`
    SELECT DISTINCT ON (m.ticket_id) m.ticket_id, m.id, m.body, m.enc_v FROM support.messages m
    WHERE m.ticket_id IN ${sql(shown.map((t) => t.id))} AND m.author <> 'note'
    ORDER BY m.ticket_id, m.created_at DESC, m.id DESC`) as { ticket_id: string; id: string; body: string; enc_v: number }[];
  const preview = new Map(prev.map((m) => [m.ticket_id, (m.enc_v > 0 ? decryptField(m.body, `messages:${m.id}:body`) : m.body).slice(0, 160)]));
  return shown.map((t) => ({ ...t, preview: preview.get(t.id) ?? null }));
}

export async function counts() {
  const rows = await sql`SELECT status, count(*)::int AS n FROM support.tickets GROUP BY status`;
  const out: Record<string, number> = { open: 0, answered: 0, closed: 0 };
  for (const r of rows as { status: string; n: number }[]) out[r.status] = r.n;
  return out;
}

/** The only place that writes the status: it also stops the SLA clock (not open) or lets it continue (open) */
async function writeStatus(db: SQL, ticketId: string, status: Status) {
  await db`
    UPDATE support.tickets SET status = ${status}, updated_at = now(),
      pauses = CASE WHEN ${status} = 'open' AND paused_at IS NOT NULL THEN pauses || jsonb_build_array(jsonb_build_array(paused_at, now())) ELSE pauses END,
      paused_at = CASE WHEN ${status} = 'open' THEN NULL ELSE COALESCE(paused_at, now()) END
    WHERE id = ${ticketId}`;
}

/** Add a message and set the status (customer writes → open, support answers → answered) */
export async function addMessage(
  ticket: Ticket,
  m: { author: Author; userId: string | null; authorName: string; body: string; via: Source; status?: Status },
) {
  const status: Status = m.status ?? (m.author === "customer" ? "open" : m.author === "support" ? "answered" : ticket.status);
  const id = crypto.randomUUID();
  await sql.begin(async (tx) => {
    await tx`
      INSERT INTO support.messages (id, ticket_id, author, user_id, author_name, body, via, enc_v)
      VALUES (${id}, ${ticket.id}, ${m.author}, ${m.userId}, ${encryptField(m.authorName, `messages:${id}:author_name`)},
              ${encryptField(m.body, `messages:${id}:body`)}, ${m.via}, ${currentVersion()})`;
    if (m.author === "support") await tx`UPDATE support.tickets SET first_reply_at = now() WHERE id = ${ticket.id} AND first_reply_at IS NULL`;
    await writeStatus(tx, ticket.id, status);
  });
  return { id, status };
}

export async function setStatus(ticketId: string, status: Status) {
  await writeStatus(sql, ticketId, status);
}

/** how many requests came from this address in the last 24 h (spam limit) */
export async function recentFrom(email: string, source: "web" | "mail") {
  const [r] = await sql`
    SELECT count(*)::int AS n FROM support.tickets
    WHERE email_idx = ${blindIndex(email)} AND source = ${source} AND created_at > now() - interval '1 day'`;
  return (r as { n: number }).n;
}

/** the customer's messages in this request in the last 24 h */
export async function recentMessages(ticketId: string) {
  const [r] = await sql`
    SELECT count(*)::int AS n FROM support.messages
    WHERE ticket_id = ${ticketId} AND author = 'customer' AND created_at > now() - interval '1 day'`;
  return (r as { n: number }).n;
}

// ---------- notifications ----------

/** Notification mail to all admins and agents (team.ts). true if at least one was sent. Never throws. */
export async function notifyAdminsText(title: string, text: string, url: string): Promise<boolean> {
  let any = false;
  const html = mailHtml({ titel: title.slice(0, 200), absaetze: text.replace(/\n+Beantworten:$|\n+Zum Postfach:$/, "").split(/\n{2,}/), knopf: { text: "Im Postfach öffnen", link: url } });
  for (const to of await notifyList()) {
    any = (await sendMail({ to, subject: title.slice(0, 200), text: `${text}\n${url}`, html })) || any;
  }
  return any;
}

/** New request or new customer message → mail to the team. Never throws. */
export async function notifyAdmins(ticket: Ticket, body: string, isNew: boolean, files = 0) {
  const who = ticket.name || ticket.email;
  const contact = ticket.source === "discord" ? "Discord" : ticket.email;
  const title = isNew ? `Neue Anfrage ${tag(ticket.number)}: ${ticket.subject}` : `Antwort von ${who} ${tag(ticket.number)}`;
  const att = files ? ["", `Anhänge: ${files} (im Support-Postfach)`] : [];
  const text = [`${who} (${contact})`, `Betreff: ${ticket.subject}`, "", body.slice(0, 3000), ...att, "", "Beantworten:"].join("\n");
  await notifyAdminsText(title, text, `${config.publicUrl}/admin/${ticket.id}`);
}

/**
 * Support's answer to the customer by mail from the support address (replies land in the request again).
 * Returns false if nothing was sent.
 */
export async function notifyCustomer(ticket: Ticket, reply: string): Promise<boolean> {
  const en = isEn(ticket);
  // Opens with the personal link saved on this device, otherwise after signing in with this address
  const link = `${config.publicUrl}/anfragen/${ticket.id}`;
  const text = [
    reply.slice(0, MAX_BODY),
    "",
    "--",
    en ? `Your request ${tag(ticket.number)}. Just reply to this email or answer here:` : `Deine Anfrage ${tag(ticket.number)}. Antworte einfach auf diese Mail oder hier:`,
    link,
  ].join("\n");
  const html = mailHtml({
    en,
    titel: `${tag(ticket.number)} ${ticket.subject}`,
    absaetze: [reply.slice(0, MAX_BODY)],
    knopf: { text: en ? "Open my request" : "Meine Anfrage ansehen", link },
    hinweis: en ? `Your request ${tag(ticket.number)}. You can also just reply to this email.` : `Deine Anfrage ${tag(ticket.number)}. Du kannst auch einfach auf diese Mail antworten.`,
  });
  return sendMail({ to: ticket.email, subject: `Re: ${tag(ticket.number)} ${ticket.subject}`, text, html });
}

/** Confirmation with the personal link (request without an account). Fixed text: nobody can send their own text through us. */
export async function sendConfirmation(ticket: Ticket, token: string): Promise<boolean> {
  const en = isEn(ticket);
  const subject = en ? `${tag(ticket.number)} We received your request` : `${tag(ticket.number)} Wir haben deine Anfrage bekommen`;
  const text = en
    ? [
        "Hello,",
        "",
        `thanks for your message. Your request has the number ${tag(ticket.number)}.`,
        "We usually answer within a day. The answer comes to this address.",
        "",
        "Your request and our answers:",
        accessUrl(token),
        "",
        "Keep this link to yourself. You can also simply reply to this email.",
        "",
        "Didn't write to us? Then just ignore this email.",
      ].join("\n")
    : [
        "Hallo,",
        "",
        `danke für deine Nachricht. Deine Anfrage hat die Nummer ${tag(ticket.number)}.`,
        "Wir antworten meist innerhalb eines Tages. Die Antwort kommt an diese Adresse.",
        "",
        "Deine Anfrage und unsere Antworten:",
        accessUrl(token),
        "",
        "Den Link bitte nicht weitergeben. Du kannst auch einfach auf diese Mail antworten.",
        "",
        "Du hast uns nicht geschrieben? Dann ignoriere diese Mail einfach.",
      ].join("\n");
  const html = mailHtml({
    en,
    titel: en ? `Request ${tag(ticket.number)} received` : `Anfrage ${tag(ticket.number)} ist angekommen`,
    absaetze: en
      ? ["Thanks for your message. We usually answer within a day. The answer comes to this address.", `Subject: ${ticket.subject}`]
      : ["Danke für deine Nachricht. Wir antworten meist innerhalb eines Tages. Die Antwort kommt an diese Adresse.", `Betreff: ${ticket.subject}`],
    knopf: { text: en ? "Open my request" : "Meine Anfrage ansehen", link: accessUrl(token) },
    hinweis: en
      ? "Keep this link to yourself. You can also simply reply to this email. Didn't write to us? Then just ignore this email."
      : "Den Link bitte nicht weitergeben. Du kannst auch einfach auf diese Mail antworten. Du hast uns nicht geschrieben? Dann ignoriere diese Mail einfach.",
  });
  return sendMail({ to: ticket.email, subject, text, html });
}
