// Sign-in by mail link, without a password.
// The team (SUPPORT_ADMINS and support.team, ID admin:<mail>) sees the inbox. Who may do what: team.ts.
// Customers (ID kunde:<mail>) only see their own requests (same mail address). Only people who already have a request get a link.
// Without sign-in the personal link /anfrage#<token> still works (see tickets.ts).
import { config } from "./config";
import { randomToken, safeEqual, sha256 } from "./crypto";
import { blindIndex } from "./datacrypt";
import { sql } from "./db";
import { sendMail } from "./mail";
import { mailHtml } from "./mailhtml";
import { roleOf, type Role } from "./team";

export const COOKIE = "support_session";

export interface User {
  id: string;
  username: string;
  email: string;
  /** role on the team, null = customer */
  role: Role | null;
}

/** for the web app: team = may open the inbox, admin = may do everything */
export const withRole = (u: User) => ({ ...u, team: u.role !== null, admin: u.role === "admin" });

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
 * Send a sign-in link. Always returns the same, whether or not the address is on the team (reveals nothing).
 * The code is in the fragment (#code=…): mail scanners that only fetch the link do not use it up.
 */
export async function requestLoginLink(emailRaw: string): Promise<void> {
  const email = emailRaw.trim().toLowerCase();
  // Links only go to team addresses and addresses with at least one request (no mail to strangers)
  if (!(await roleOf(email))) {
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

/** Redeem a link: returns the user and deletes the link. Works only once. */
export async function redeemLoginLink(token: string): Promise<User | null> {
  if (!token || token.length > 100) return null;
  const rows = await sql`DELETE FROM support.login_links WHERE token_hash = ${sha256(token)} AND expires_at > now() RETURNING email`;
  const email = (rows[0] as { email: string } | undefined)?.email;
  if (!email) return null;
  // Check the role now: the person may have been removed from the team since the mail was sent (then a customer)
  const role = await roleOf(email);
  const id = `${role ? "admin" : "kunde"}:${email}`;
  await sql`
    INSERT INTO support.users (id, username, email) VALUES (${id}, ${usernameOf(email)}, ${email})
    ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, last_seen_at = now()
  `;
  return { id, username: usernameOf(email), email, role };
}

/**
 * Sign-in with a verified mail address from Google, GitHub or OIDC (oauth.ts).
 * Same rule as the mail link: team (team.ts), customers only with at least one request. Otherwise null.
 */
export async function signInEmail(emailRaw: string): Promise<User | null> {
  const email = emailRaw.trim().toLowerCase();
  if (!email || email.length > 254) return null;
  const role = await roleOf(email);
  if (!role) {
    const rows = await sql`SELECT 1 FROM support.tickets WHERE email_idx = ${blindIndex(email)} LIMIT 1`;
    if (!rows.length) return null;
  }
  const id = `${role ? "admin" : "kunde"}:${email}`;
  await sql`
    INSERT INTO support.users (id, username, email) VALUES (${id}, ${usernameOf(email)}, ${email})
    ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, last_seen_at = now()
  `;
  return { id, username: usernameOf(email), email, role };
}

/** Emergency access with SUPPORT_ADMIN_KEY (only if set and long enough). Signs in as the first admin in SUPPORT_ADMINS. */
export async function redeemAdminKey(key: string): Promise<User | null> {
  if (config.adminKey.length < 32 || !safeEqual(config.adminKey, key)) return null;
  const email = config.admins[0];
  if (!email) return null;
  const id = `admin:${email}`;
  await sql`
    INSERT INTO support.users (id, username, email) VALUES (${id}, ${usernameOf(email)}, ${email})
    ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, last_seen_at = now()
  `;
  return { id, username: usernameOf(email), email, role: "admin" };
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

/** signed-in person from the cookie, otherwise null. The role is read fresh every time: changes apply immediately. */
export async function getUser(req: Request): Promise<User | null> {
  const token = readCookie(req.headers.get("cookie"), COOKIE);
  if (!token || token.length > 100) return null;
  const rows = await sql`
    SELECT u.id, u.username, u.email FROM support.sessions s JOIN support.users u ON u.id = s.user_id
    WHERE s.token_hash = ${sha256(token)} AND s.expires_at > now()
  `;
  const u = rows[0] as Omit<User, "role"> | undefined;
  if (!u) return null;
  // Whoever is no longer on the team is out immediately
  if (u.id.startsWith("admin:")) {
    const role = await roleOf(u.email);
    return role ? { ...u, role } : null;
  }
  return u.id.startsWith("kunde:") ? { ...u, role: null } : null;
}

/**
 * Protection against other sites (CSRF): changes only with our own Origin.
 * Browsers always send Origin with POST/PUT/PATCH/DELETE.
 */
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  return origin === config.publicUrl || (!config.prod && !!origin && /^http:\/\/localhost:\d+$/.test(origin));
}
