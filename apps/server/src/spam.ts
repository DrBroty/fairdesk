// Spam protection for "Report a problem" without sign-in. No third-party service (no captcha, for privacy):
// 1. Form token: the server issues a signed timestamp when the form opens. Submitting works after MIN_FILL_MS
//    at the earliest (bots fill in instantly) and MAX_FORM_AGE_MS at the latest.
// 2. Honeypot field "website": invisible to people, bots fill it in.
// 3. Limits per IP and per mail address (in this process, enough for one server).
// 4. Links: more than MAX_LINKS links in the text without sign-in = spam.
import { config } from "./config";
import { safeEqual } from "./crypto";

export const MIN_FILL_MS = 3_000;
export const MAX_FORM_AGE_MS = 6 * 60 * 60 * 1000;
export const MAX_LINKS = 3;

let fallbackKey: string | null = null;
function key() {
  if (config.internSecret) return `support-form:${config.internSecret}`;
  fallbackKey ??= crypto.randomUUID();
  return fallbackKey;
}

const sign = (ts: string) => new Bun.CryptoHasher("sha256", key()).update(ts).digest("base64url");

export function newFormToken(now = Date.now()) {
  const ts = String(now);
  return `${ts}.${sign(ts)}`;
}

/** null = fine, otherwise a reason (only for the log) */
export function checkFormToken(token: unknown, now = Date.now()): string | null {
  if (typeof token !== "string" || token.length > 200) return "kein Schein";
  const [ts, mac] = token.split(".");
  if (!ts || !mac || !/^\d{10,16}$/.test(ts)) return "Schein kaputt";
  if (!safeEqual(sign(ts), mac)) return "Schein falsch";
  const age = now - Number(ts);
  if (age < MIN_FILL_MS) return "zu schnell";
  if (age > MAX_FORM_AGE_MS) return "zu alt";
  return null;
}

export const countLinks = (text: string) => (text.match(/https?:\/\/|www\./gi) ?? []).length;

/** counter with a sliding time window, e.g. 5 requests per IP and hour */
export class Limiter {
  private hits = new Map<string, number[]>();
  constructor(
    private max: number,
    private windowMs: number,
  ) {}

  /** true = allowed (and counted) */
  take(id: string, now = Date.now()): boolean {
    const list = (this.hits.get(id) ?? []).filter((t) => now - t < this.windowMs);
    if (list.length >= this.max) {
      this.hits.set(id, list);
      return false;
    }
    list.push(now);
    this.hits.set(id, list);
    // clean up now and then so the list does not grow forever
    if (this.hits.size > 5000) {
      for (const [k, v] of this.hits) if (!v.some((t) => now - t < this.windowMs)) this.hits.delete(k);
    }
    return true;
  }
}

/** IP of the browser. The reverse proxy must set X-Forwarded-For itself (replacing values from outside). */
export function clientIp(req: Request, direct: string | null) {
  if (config.prod) {
    const xff = req.headers.get("x-forwarded-for");
    if (xff) return xff.split(",")[0]!.trim().slice(0, 64);
  }
  return direct ?? "unbekannt";
}
