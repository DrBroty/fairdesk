// Settings from the environment. All variables: .env.example and docs/SELF-HOSTING.md
const prod = process.env.NODE_ENV === "production";
const url = (v: string | undefined, fallback: string) => (v || fallback).replace(/\/$/, "");
const list = (v: string | undefined) =>
  (v || "")
    .split(/[\s,]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

export const config = {
  port: Number(process.env.PORT) || 3300,
  databaseUrl: process.env.DATABASE_URL || "postgres://support:support@localhost:5432/supporttest",
  /** Name of the product this help center supports (titles, mails, footer) */
  productName: (process.env.PRODUCT_NAME || "Fairdesk").trim(),
  /** One sentence for search engines and the start page */
  productDescription: (process.env.PRODUCT_DESCRIPTION || "").trim(),
  /** own address, e.g. https://support.example.com (Origin check, cookies, links in mails) */
  publicUrl: url(process.env.PUBLIC_URL, "http://localhost:3300"),
  /** Your app (links from articles via @app/…). Empty = such links are dropped */
  appUrl: url(process.env.APP_URL, ""),
  /** Status page (link in the footer and in the outage banner) */
  statusUrl: url(process.env.STATUS_URL, ""),
  /** Imprint and privacy policy (footer). Empty = no link */
  imprintUrl: url(process.env.IMPRINT_URL, ""),
  privacyUrl: url(process.env.PRIVACY_URL, ""),
  /** "Source code" link in the footer (AGPL-3.0, section 13). If you change the code, enter your own repo */
  sourceUrl: url(process.env.SOURCE_URL, "https://github.com/DrBroty/fairdesk"),
  /** Data for the outage banner: Kuma page in the form https://host/status/<slug>. Empty = no banner */
  statusSource: url(process.env.STATUS_SOURCE, ""),
  /** Outage banner: only status page groups whose name contains this. Empty = all groups of that page */
  statusGroup: (process.env.STATUS_GROUP || "").trim(),
  /** Reminder about open requests without an answer after this many hours (one mail to the team). 0 = off */
  remindHours: Math.max(0, Number(process.env.SUPPORT_REMIND_HOURS ?? 48) || 0),
  /** Address that answers come from and that customers write to */
  supportEmail: (process.env.SUPPORT_EMAIL || "support@example.com").toLowerCase(),
  /** Sender line of the mails. Empty = "<PRODUCT_NAME> Support <SUPPORT_EMAIL>" */
  mailFrom: process.env.MAIL_FROM || "",
  /** Outgoing mail (nodemailer), e.g. smtps://user:pass@smtp.example.com:465. Empty = mails only go to the log */
  smtpUrl: process.env.EMAIL_SMTP_URL || "",
  /** Key for incoming mail (/api/intern/mail), at least 32 characters. Same value in the mail worker (deploy/email-worker.js) */
  internSecret: process.env.INTERN_SECRET || "",
  /** Admins: mail addresses, comma separated. They sign in with a link sent to that address */
  admins: list(process.env.SUPPORT_ADMINS),
  /** Emergency access: secret key (at least 32 characters) instead of a sign-in link, signs in as the first address in SUPPORT_ADMINS. Empty = off */
  adminKey: process.env.SUPPORT_ADMIN_KEY || "",
  /** Discord tickets (optional, discord/bot.ts): bot token. Empty = off */
  discordToken: process.env.DISCORD_BOT_TOKEN || "",
  /** Channel with the "Open ticket" button, the private threads are created in it */
  discordChannel: (process.env.DISCORD_TICKET_CHANNEL || "").trim(),
  /** Team role: mentioned in the thread, its messages count as support. Empty = everyone counts as a customer */
  discordTeamRole: (process.env.DISCORD_TEAM_ROLE || "").trim(),
  /** Language of the bot texts in Discord */
  discordLang: (process.env.DISCORD_LANG === "de" ? "de" : "en") as "de" | "en",
  /** Sign in with Google (optional). Empty = no button. Redirect URI: <PUBLIC_URL>/api/auth/oauth/google/callback */
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
  /** Sign in with GitHub (optional). Callback URL: <PUBLIC_URL>/api/auth/oauth/github/callback */
  githubClientId: process.env.GITHUB_CLIENT_ID || "",
  githubClientSecret: process.env.GITHUB_CLIENT_SECRET || "",
  /** Your own OpenID Connect provider (optional, e.g. Keycloak, Authentik). Issuer without /.well-known/… */
  oidcIssuer: url(process.env.OIDC_ISSUER, ""),
  oidcClientId: process.env.OIDC_CLIENT_ID || "",
  oidcClientSecret: process.env.OIDC_CLIENT_SECRET || "",
  /** Text on the button, e.g. "Company SSO" */
  oidcName: (process.env.OIDC_NAME || "SSO").trim(),
  /** Folder with the built web app */
  webDist: process.env.WEB_DIST || new URL("../../web/dist", import.meta.url).pathname,
  /** Help articles (Markdown) */
  contentDir: process.env.CONTENT_DIR || new URL("../../../content", import.meta.url).pathname,
  prod,
  /** Session: 30 days, sign-in link: 15 minutes */
  sessionMs: 30 * 24 * 60 * 60 * 1000,
  loginLinkMs: 15 * 60 * 1000,
};

if (!config.mailFrom) config.mailFrom = `${config.productName} Support <${config.supportEmail}>`;

export function checkConfig() {
  if (config.prod && config.internSecret.length < 32) {
    throw new Error("INTERN_SECRET fehlt oder ist zu kurz (mind. 32 Zeichen). See docs/SELF-HOSTING.md.");
  }
  if (config.prod && !config.admins.length) throw new Error("SUPPORT_ADMINS ist leer: niemand könnte sich anmelden. See docs/SELF-HOSTING.md.");
  if (config.prod && !config.smtpUrl) throw new Error("EMAIL_SMTP_URL fehlt: ohne Mailversand gibt es keine Anmelde-Links und Antworten.");
}

/** listed in SUPPORT_ADMINS (.env): always admin. Role of everyone else: team.ts, roleOf */
export const isEnvAdmin = (email: string | null | undefined) => !!email && config.admins.includes(email.trim().toLowerCase());
