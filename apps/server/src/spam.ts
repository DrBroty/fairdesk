// Spam-Schutz für „Problem melden“ ohne Anmeldung. Ohne fremden Dienst (kein Captcha, Nutzer-Regel Datenschutz):
// 1. Formular-Schein: der Server stellt beim Öffnen einen signierten Zeitstempel aus. Abschicken frühestens
//    nach MIN_FILL_MS (Bots füllen sofort aus) und höchstens nach MAX_FORM_AGE_MS.
// 2. Honigtopf-Feld "website": für Menschen unsichtbar, Bots füllen es aus.
// 3. Grenzen je IP und je Mail-Adresse (in diesem Prozess, reicht für einen Server).
// 4. Links: mehr als MAX_LINKS Links im Text ohne Anmeldung = Spam.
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

/** null = in Ordnung, sonst ein Grund (nur fürs Log) */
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

/** Zähler mit Zeitfenster (gleitend), z. B. 5 Anfragen je IP und Stunde */
export class Limiter {
  private hits = new Map<string, number[]>();
  constructor(
    private max: number,
    private windowMs: number,
  ) {}

  /** true = erlaubt (und gezählt) */
  take(id: string, now = Date.now()): boolean {
    const list = (this.hits.get(id) ?? []).filter((t) => now - t < this.windowMs);
    if (list.length >= this.max) {
      this.hits.set(id, list);
      return false;
    }
    list.push(now);
    this.hits.set(id, list);
    // ab und zu aufräumen, damit die Liste nicht endlos wächst
    if (this.hits.size > 5000) {
      for (const [k, v] of this.hits) if (!v.some((t) => now - t < this.windowMs)) this.hits.delete(k);
    }
    return true;
  }
}

/** IP des Browsers. Caddy setzt X-Forwarded-For selbst (fremde Werte von außen ersetzt es). */
export function clientIp(req: Request, direct: string | null) {
  if (config.prod) {
    const xff = req.headers.get("x-forwarded-for");
    if (xff) return xff.split(",")[0]!.trim().slice(0, 64);
  }
  return direct ?? "unbekannt";
}
