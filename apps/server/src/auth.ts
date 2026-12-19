// Anmeldung per Mail-Link, ohne Passwort.
// Support-Mitarbeiter (SUPPORT_ADMINS, Kennung admin:<mail>) sehen das Postfach.
// Kunden (Kennung kunde:<mail>) sehen nur ihre eigenen Anfragen (gleiche Mail-Adresse). Link bekommt nur, wer schon eine Anfrage hat.
// Ohne Anmeldung geht weiter der persönliche Link /anfrage#<token> (siehe tickets.ts).
import { config, isAdminEmail } from "./config";
import { randomToken, safeEqual, sha256 } from "./crypto";
import { blindIndex } from "./datacrypt";
import { sql } from "./db";
import { sendMail } from "./mail";
import { mailHtml } from "./mailhtml";

export const COOKIE = "support_session";

export interface User {
  id: string;
  username: string;
  email: string;
}

/** Admin nur mit Kennung admin:… (und weiter in SUPPORT_ADMINS, siehe getUser) */
export const withRole = (u: User) => ({ ...u, admin: u.id.startsWith("admin:") });

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

const secure = () => (config.publicUrl.startsWith("https://") ? "; Secure" : "");

export function sessionCookie(token: string, maxAgeMs: number) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(maxAgeMs / 1000)}${secure()}`;
}

const usernameOf = (email: string) => email.split("@")[0]!.slice(0, 60);

/**
 * Anmelde-Link verschicken. Gibt immer dasselbe zurück, egal ob die Adresse Admin ist (verrät nichts).
 * Der Link steht im Fragment (#code=…): Mail-Scanner, die ihn nur abrufen, verbrauchen ihn nicht.
 */
export async function requestLoginLink(emailRaw: string): Promise<void> {
  const email = emailRaw.trim().toLowerCase();
  // Link nur an Team-Adressen und an Adressen mit mindestens einer Anfrage (kein Mail-Versand an Fremde)
  if (!isAdminEmail(email)) {
    const rows = await sql`SELECT 1 FROM support.tickets WHERE email_idx = ${blindIndex(email)} LIMIT 1`;
    if (!rows.length) return;
  }
  const token = randomToken();
  await sql`DELETE FROM support.login_links WHERE expires_at < now()`;
  await sql`INSERT INTO support.login_links (token_hash, email, expires_at) VALUES (${sha256(token)}, ${email}, ${new Date(Date.now() + config.loginLinkMs)})`;
  const link = `${config.publicUrl}/anmelden#code=${token}`;
  await sendMail({
    to: email,
    subject: `Anmelden beim ${config.productName}-Support`,
    text: [
      "Hallo,",
      "",
      `mit diesem Link meldest du dich beim ${config.productName}-Support an und siehst deine Anfragen (gilt 15 Minuten, nur einmal):`,
      link,
      "",
      "Du hast das nicht angefordert? Dann ignoriere diese Mail.",
    ].join("\n"),
    html: mailHtml({
      titel: "Anmelden beim Support",
      absaetze: [`Mit dem Knopf meldest du dich beim ${config.productName}-Support an und siehst deine Anfragen. Der Link gilt 15 Minuten und nur einmal.`],
      knopf: { text: "Jetzt anmelden", link },
      hinweis: "Du hast das nicht angefordert? Dann ignoriere diese Mail. Ohne Klick passiert nichts.",
    }),
  });
}

/** Link einlösen: gibt den Admin zurück und löscht den Link. Zweimal geht nicht. */
export async function redeemLoginLink(token: string): Promise<User | null> {
  if (!token || token.length > 100) return null;
  const rows = await sql`DELETE FROM support.login_links WHERE token_hash = ${sha256(token)} AND expires_at > now() RETURNING email`;
  const email = (rows[0] as { email: string } | undefined)?.email;
  if (!email) return null;
  // Team-Adresse = Admin; sonst Kunde (Adresse darf zwischenzeitlich aus SUPPORT_ADMINS entfernt worden sein)
  const id = `${isAdminEmail(email) ? "admin" : "kunde"}:${email}`;
  await sql`
    INSERT INTO support.users (id, username, email) VALUES (${id}, ${usernameOf(email)}, ${email})
    ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, last_seen_at = now()
  `;
  return { id, username: usernameOf(email), email };
}

/**
 * Anmeldung mit geprüfter Mail-Adresse von Google, GitHub oder OIDC (oauth.ts).
 * Gleiche Regel wie der Mail-Link: Team aus SUPPORT_ADMINS, Kunden nur mit mindestens einer Anfrage. Sonst null.
 */
export async function signInEmail(emailRaw: string): Promise<User | null> {
  const email = emailRaw.trim().toLowerCase();
  if (!email || email.length > 254) return null;
  const admin = isAdminEmail(email);
  if (!admin) {
    const rows = await sql`SELECT 1 FROM support.tickets WHERE email_idx = ${blindIndex(email)} LIMIT 1`;
    if (!rows.length) return null;
  }
  const id = `${admin ? "admin" : "kunde"}:${email}`;
  await sql`
    INSERT INTO support.users (id, username, email) VALUES (${id}, ${usernameOf(email)}, ${email})
    ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, last_seen_at = now()
  `;
  return { id, username: usernameOf(email), email };
}

/** Notzugang mit SUPPORT_ADMIN_KEY (nur wenn gesetzt und lang genug). Meldet als erster Admin aus SUPPORT_ADMINS an. */
export async function redeemAdminKey(key: string): Promise<User | null> {
  if (config.adminKey.length < 32 || !safeEqual(config.adminKey, key)) return null;
  const email = config.admins[0];
  if (!email) return null;
  const id = `admin:${email}`;
  await sql`
    INSERT INTO support.users (id, username, email) VALUES (${id}, ${usernameOf(email)}, ${email})
    ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, last_seen_at = now()
  `;
  return { id, username: usernameOf(email), email };
}

export async function createSession(userId: string) {
  const token = randomToken();
  const expires = new Date(Date.now() + config.sessionMs);
  await sql`INSERT INTO support.sessions (token_hash, user_id, expires_at) VALUES (${sha256(token)}, ${userId}, ${expires})`;
  return token;
}

export async function deleteSession(token: string) {
  await sql`DELETE FROM support.sessions WHERE token_hash = ${sha256(token)}`;
}

/** angemeldeter Admin oder Kunde aus dem Cookie, sonst null. Wer nicht mehr in SUPPORT_ADMINS steht, ist sofort draußen. */
export async function getUser(req: Request): Promise<User | null> {
  const token = readCookie(req.headers.get("cookie"), COOKIE);
  if (!token || token.length > 100) return null;
  const rows = await sql`
    SELECT u.id, u.username, u.email FROM support.sessions s JOIN support.users u ON u.id = s.user_id
    WHERE s.token_hash = ${sha256(token)} AND s.expires_at > now()
  `;
  const u = rows[0] as User | undefined;
  if (!u) return null;
  // Wer nicht mehr in SUPPORT_ADMINS steht, ist als Admin sofort draußen
  if (u.id.startsWith("admin:")) return isAdminEmail(u.email) ? u : null;
  return u.id.startsWith("kunde:") ? u : null;
}

/**
 * Schutz vor fremden Seiten (CSRF): Änderungen nur mit eigenem Origin.
 * Browser schicken Origin bei POST/PUT/PATCH/DELETE immer mit.
 */
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  return origin === config.publicUrl || (!config.prod && !!origin && /^http:\/\/localhost:\d+$/.test(origin));
}
