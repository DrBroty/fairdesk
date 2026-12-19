// Anmelden mit Google, GitHub oder eigenem OIDC-Anbieter (optional, je Anbieter Client-ID + Secret in der .env).
// Gleiche Regel wie der Mail-Link (auth.ts, signInEmail): Team aus SUPPORT_ADMINS, Kunden nur mit vorhandener Anfrage.
// Es zählt nur eine vom Anbieter geprüfte Mail-Adresse. Ablauf: Authorization Code mit PKCE und state (Cookie, 10 Minuten).
// Microsoft fehlt bewusst: dort ist die Mail-Adresse im Token nicht sicher geprüft.
import { config } from "./config";
import { randomToken, safeEqual } from "./crypto";

export type ProviderId = "google" | "github" | "oidc";
export const OAUTH_COOKIE = "support_oauth";
const COOKIE_PATH = "/api/auth/oauth";

interface Endpoints {
  authorize: string;
  token: string;
  userinfo: string;
}

interface Provider {
  id: ProviderId;
  name: string;
  clientId: string;
  clientSecret: string;
  scope: string;
  endpoints: () => Promise<Endpoints>;
  /** geprüfte Mail-Adresse mit dem Zugangs-Token, sonst null */
  email: (accessToken: string, e: Endpoints, f: typeof fetch) => Promise<string | null>;
}

/** Mail aus dem OIDC-Userinfo-Endpunkt, nur mit email_verified = true */
async function oidcEmail(accessToken: string, e: Endpoints, f: typeof fetch) {
  const r = await f(e.userinfo, { headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
  if (!r.ok) return null;
  const u = (await r.json()) as { email?: unknown; email_verified?: unknown };
  return typeof u.email === "string" && (u.email_verified === true || u.email_verified === "true") ? u.email : null;
}

let discovered: { issuer: string; at: number; e: Endpoints } | null = null;

/** OIDC-Discovery (/.well-known/openid-configuration), 1 Stunde gemerkt */
async function discover(issuer: string, f: typeof fetch = fetch): Promise<Endpoints> {
  if (discovered && discovered.issuer === issuer && Date.now() - discovered.at < 3_600_000) return discovered.e;
  const r = await f(`${issuer}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`OIDC-Discovery ${r.status}`);
  const d = (await r.json()) as { authorization_endpoint?: string; token_endpoint?: string; userinfo_endpoint?: string };
  if (!d.authorization_endpoint || !d.token_endpoint || !d.userinfo_endpoint) throw new Error("OIDC-Discovery unvollständig");
  const e = { authorize: d.authorization_endpoint, token: d.token_endpoint, userinfo: d.userinfo_endpoint };
  discovered = { issuer, at: Date.now(), e };
  return e;
}

export function providers(): Provider[] {
  const out: Provider[] = [];
  if (config.googleClientId && config.googleClientSecret)
    out.push({
      id: "google",
      name: "Google",
      clientId: config.googleClientId,
      clientSecret: config.googleClientSecret,
      scope: "openid email",
      endpoints: async () => ({
        authorize: "https://accounts.google.com/o/oauth2/v2/auth",
        token: "https://oauth2.googleapis.com/token",
        userinfo: "https://openidconnect.googleapis.com/v1/userinfo",
      }),
      email: oidcEmail,
    });
  if (config.githubClientId && config.githubClientSecret)
    out.push({
      id: "github",
      name: "GitHub",
      clientId: config.githubClientId,
      clientSecret: config.githubClientSecret,
      scope: "user:email",
      endpoints: async () => ({
        authorize: "https://github.com/login/oauth/authorize",
        token: "https://github.com/login/oauth/access_token",
        userinfo: "https://api.github.com/user/emails",
      }),
      // Hauptadresse, nur wenn GitHub sie geprüft hat
      email: async (accessToken, e, f) => {
        const r = await f(e.userinfo, {
          headers: { authorization: `Bearer ${accessToken}`, accept: "application/vnd.github+json", "user-agent": "Fairdesk" },
          signal: AbortSignal.timeout(10_000),
        });
        if (!r.ok) return null;
        const list = (await r.json()) as { email?: string; primary?: boolean; verified?: boolean }[];
        const m = Array.isArray(list) ? list.find((x) => x.primary && x.verified) : undefined;
        return m?.email ?? null;
      },
    });
  if (config.oidcIssuer && config.oidcClientId && config.oidcClientSecret)
    out.push({
      id: "oidc",
      name: config.oidcName,
      clientId: config.oidcClientId,
      clientSecret: config.oidcClientSecret,
      scope: "openid email",
      endpoints: () => discover(config.oidcIssuer),
      email: oidcEmail,
    });
  return out;
}

/** für /api/config: welche Knöpfe die Anmelde-Seite zeigt */
export const loginProviders = () => providers().map((p) => ({ id: p.id, name: p.name }));

const redirectUri = (id: ProviderId) => `${config.publicUrl}${COOKIE_PATH}/${id}/callback`;
const secure = () => (config.publicUrl.startsWith("https://") ? "; Secure" : "");
const stateCookie = (value: string, maxAge: number) => `${OAUTH_COOKIE}=${value}; Path=${COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure()}`;

async function challenge(verifier: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return Buffer.from(hash).toString("base64url");
}

/** Weiterleitung zum Anbieter. null = Anbieter nicht eingerichtet. */
export async function startUrl(id: string): Promise<{ location: string; cookie: string } | null> {
  const p = providers().find((x) => x.id === id);
  if (!p) return null;
  const e = await p.endpoints();
  const state = randomToken();
  const verifier = randomToken();
  const u = new URL(e.authorize);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", p.clientId);
  u.searchParams.set("redirect_uri", redirectUri(p.id));
  u.searchParams.set("scope", p.scope);
  u.searchParams.set("state", state);
  u.searchParams.set("code_challenge", await challenge(verifier));
  u.searchParams.set("code_challenge_method", "S256");
  if (p.id === "google") u.searchParams.set("prompt", "select_account");
  return { location: u.toString(), cookie: stateCookie(`${p.id}.${state}.${verifier}`, 600) };
}

export const clearStateCookie = () => stateCookie("", 0);

export type CallbackResult = { email: string } | { error: "abgelehnt" | "ungueltig" | "keine-mail" | "fehler" };

/** Rückkehr vom Anbieter: state prüfen, Code eintauschen, geprüfte Mail-Adresse holen */
export async function callback(id: string, url: URL, cookieValue: string | null, f: typeof fetch = fetch): Promise<CallbackResult> {
  const p = providers().find((x) => x.id === id);
  if (!p) return { error: "ungueltig" };
  if (url.searchParams.get("error")) return { error: "abgelehnt" };
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const [cid, cstate, verifier] = (cookieValue ?? "").split(".");
  if (!code || !state || cid !== p.id || !cstate || !verifier || !safeEqual(cstate, state)) return { error: "ungueltig" };
  try {
    const e = await p.endpoints();
    const r = await f(e.token, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri(p.id),
        client_id: p.clientId,
        client_secret: p.clientSecret,
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const t = (await r.json().catch(() => ({}))) as { access_token?: unknown };
    if (!r.ok || typeof t.access_token !== "string") return { error: "fehler" };
    const email = await p.email(t.access_token, e, f);
    return email ? { email: email.trim().toLowerCase() } : { error: "keine-mail" };
  } catch (err) {
    console.error(`support: Anmeldung mit ${p.name} ging nicht`, err instanceof Error ? err.message : err);
    return { error: "fehler" };
  }
}
