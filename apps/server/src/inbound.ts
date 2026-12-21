// Mail to the support address: the Cloudflare worker passes it on (POST /api/intern/mail, key INTERN_SECRET).
// Subject with [#number] from the address of the request → answer in that request. Otherwise a new request.
// Automatic mail (out of office, undeliverable, newsletters) is not accepted, it would cause loops.
import PostalMime from "postal-mime";
import { config } from "./config";
import {
  addMessage, cleanBody, createTicket, looksLikeEmail, notifyAdmins, oneLine, recentFrom, recentMessages,
  ticketByNumber, MAX_NAME, MAX_SUBJECT, type Ticket,
} from "./tickets";

/** at most this many new requests by mail per sender and day */
export const MAX_MAIL_TICKETS_PER_DAY = 10;
/** at most this many customer messages per request and day */
export const MAX_MESSAGES_PER_DAY = 30;

/** what the worker knows about the sender: DMARC result and From address */
export type InboundAuth = { dmarc: string | null; headerFrom: string | null };

const domainOf = (address: string) => address.slice(address.lastIndexOf("@") + 1).toLowerCase();

/**
 * Is the From sender genuine? Only verified senders may write into an existing request.
 * - The worker sends `dmarc` (even if null): only "pass" counts, and `headerFrom` must be the From address.
 *   null means "inconclusive" there (no DMARC line, two From lines, From does not match) → no.
 * - Field missing entirely: fall back to an envelope sender from the same domain.
 * - More than one From line: never.
 */
export function senderVerified(from: string, envelopeFrom: string, auth: InboundAuth | null, fromHeaders = 1): boolean {
  if (fromHeaders !== 1) return false;
  if (auth) {
    if (auth.dmarc?.toLowerCase() !== "pass") return false;
    return !auth.headerFrom || auth.headerFrom.trim().toLowerCase() === from;
  }
  const env = (envelopeFrom || "").trim().toLowerCase();
  return looksLikeEmail(env) && domainOf(env) === domainOf(from);
}

export type InboundResult =
  | { action: "created"; ticket: Ticket; keepCopy: boolean }
  | { action: "replied"; ticket: Ticket; keepCopy: boolean }
  | { action: "ignored"; reason: string };

const NUMBER_TAG = /\[#(\d{3,12})\]/;

/** out-of-office notice, bounce, mailing list: not a request */
export function isAutomatic(headers: { key: string; value: string }[], from: string): string | null {
  const h = (k: string) => headers.find((x) => x.key.toLowerCase() === k)?.value.trim().toLowerCase() ?? "";
  const auto = h("auto-submitted");
  if (auto && auto !== "no") return "Auto-Submitted";
  if (["bulk", "junk", "list", "auto_reply"].includes(h("precedence"))) return "Precedence";
  if (h("x-autoreply") || h("x-autorespond") || h("x-auto-response-suppress").includes("all")) return "Autoreply";
  if (h("list-id") || h("list-unsubscribe")) return "Verteiler";
  const local = from.split("@")[0]!.toLowerCase();
  if (["mailer-daemon", "postmaster", "noreply", "no-reply", "donotreply", "do-not-reply"].includes(local)) return "Systemadresse";
  return null;
}

/** cut off quoted history below an answer ("On … wrote …:", "> …", "-----Original Message-----") */
export function stripQuoted(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const cut = lines.findIndex((l, i) => {
    const t = l.trim();
    if (/^(am|on)\s.+(schrieb|wrote)\b.*:?$/i.test(t)) return true;
    // Gmail sometimes wraps the "On … wrote" line onto two lines
    if (/^(am|on)\s.+/i.test(t) && /(schrieb|wrote).*:$/i.test(lines[i + 1]?.trim() ?? "")) return true;
    if (/^-{2,}\s*(original message|ursprüngliche nachricht|weitergeleitete nachricht|forwarded message)/i.test(t)) return true;
    if (/^(von|from):\s.+/i.test(t) && /^(gesendet|sent|datum|date):\s/i.test(lines[i + 1]?.trim() ?? "")) return true;
    // footer of our own mails
    if (t === "--" && /^(deine anfrage|your request) \[#\d+\]/i.test(lines[i + 1]?.trim() ?? "")) return true;
    return false;
  });
  const kept = (cut >= 0 ? lines.slice(0, cut) : lines).filter((l) => !/^\s*>/.test(l));
  return kept.join("\n").trim();
}

function htmlToText(html: string) {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h\d|blockquote)>/gi, "\n")
    .replace(/<blockquote[\s\S]*?<\/blockquote>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

export async function handleInboundMail(raw: string, envelopeFrom: string, auth: InboundAuth | null = null): Promise<InboundResult> {
  const mail = await new PostalMime().parse(raw);
  // Identity = From (never Reply-To: any sender can put anything there). Answers go to From.
  const header = mail.from?.address || envelopeFrom;
  const from = (header || "").trim().toLowerCase();
  if (!looksLikeEmail(from)) return { action: "ignored", reason: "kein Absender" };
  if (from === config.supportEmail.toLowerCase()) return { action: "ignored", reason: "eigene Adresse" };
  const automatic = isAutomatic(mail.headers ?? [], from);
  if (automatic) return { action: "ignored", reason: automatic };

  const subject = oneLine(mail.subject || "", MAX_SUBJECT) || "(ohne Betreff)";
  const fullText = mail.text?.trim() ? mail.text : mail.html ? htmlToText(mail.html) : "";
  const attachments = (mail.attachments ?? []).filter((a) => a.disposition !== "inline" || !a.contentId);
  const names = attachments.map((a) => oneLine(a.filename || "Datei", 80));
  const note = names.length ? `\n\n[Anhänge in der Mail: ${names.join(", ")}. Die Mail liegt zusätzlich im Postfach des Betreibers.]` : "";
  const keepCopy = names.length > 0;

  const num = subject.match(NUMBER_TAG);
  if (num) {
    const ticket = await ticketByNumber(Number(num[1]));
    // only from the address we wrote to (otherwise anyone could write into other people's requests)
    if (ticket && ticket.email.toLowerCase() === from) {
      // … and only if the sender is verified. Otherwise the mail stays with the operator (keepCopy).
      const fromHeaders = (mail.headers ?? []).filter((h) => h.key.toLowerCase() === "from").length;
      if (!senderVerified(from, envelopeFrom, auth, fromHeaders)) return { action: "ignored", reason: "Absender nicht geprüft (DMARC)" };
      if ((await recentMessages(ticket.id)) >= MAX_MESSAGES_PER_DAY) return { action: "ignored", reason: "zu viele Nachrichten" };
      const body = cleanBody(stripQuoted(fullText) || fullText) + note;
      if (!body.trim()) return { action: "ignored", reason: "leer" };
      await addMessage(ticket, { author: "customer", userId: null, authorName: ticket.name || from, body, via: "mail" });
      void notifyAdmins(ticket, body, false);
      return { action: "replied", ticket, keepCopy };
    }
  }

  if ((await recentFrom(from, "mail")) >= MAX_MAIL_TICKETS_PER_DAY) return { action: "ignored", reason: "zu viele Anfragen" };
  const body = cleanBody(fullText) + note;
  if (!body.trim()) return { action: "ignored", reason: "leer" };
  const name = oneLine(mail.from?.name || "", MAX_NAME);
  const { ticket } = await createTicket({
    userId: null,
    email: from,
    name,
    subject: subject.replace(NUMBER_TAG, "").trim() || "(ohne Betreff)",
    category: "anderes",
    body,
    source: "mail",
  });
  void notifyAdmins(ticket, body, true);
  return { action: "created", ticket, keepCopy };
}
