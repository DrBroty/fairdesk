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
  /** eigene Adresse, z. B. https://support.example.com (Origin-Prüfung, Cookies, Links in Mails) */
  publicUrl: url(process.env.PUBLIC_URL, "http://localhost:3300"),
  /** Your app (links from articles via @app/…). Empty = such links are dropped */
  appUrl: url(process.env.APP_URL, ""),
  /** Statusseite (Link in der Fußzeile und im Störungs-Banner) */
  statusUrl: url(process.env.STATUS_URL, ""),
  /** Impressum und Datenschutz (Fußzeile). Leer = Link fehlt */
  imprintUrl: url(process.env.IMPRINT_URL, ""),
  privacyUrl: url(process.env.PRIVACY_URL, ""),
  /** Link "Quellcode" in der Fußzeile (AGPL-3.0, Abschnitt 13). Eigene Änderungen = eigenes Repo eintragen */
  sourceUrl: url(process.env.SOURCE_URL, "https://github.com/DrBroty/fairdesk"),
  /** Daten fürs Störungs-Banner: Kuma-Seite in der Form https://host/status/<slug>. Leer = kein Banner */
  statusSource: url(process.env.STATUS_SOURCE, ""),
  /** Störungs-Banner: nur Gruppen der Statusseite, deren Name das enthält. Leer = alle Gruppen dieser Seite */
  statusGroup: (process.env.STATUS_GROUP || "").trim(),
  /** Erinnerung an offene Anfragen ohne Antwort nach so vielen Stunden (Sammel-Mail an Admins). 0 = aus */
  remindHours: Math.max(0, Number(process.env.SUPPORT_REMIND_HOURS ?? 48) || 0),
  /** Adresse, von der Antworten kommen und an die Kunden antworten */
  supportEmail: (process.env.SUPPORT_EMAIL || "support@example.com").toLowerCase(),
  /** Absender-Zeile der Mails. Leer = "<PRODUCT_NAME> Support <SUPPORT_EMAIL>" */
  mailFrom: process.env.MAIL_FROM || "",
  /** Mailversand (nodemailer), z. B. smtps://user:pass@smtp.example.com:465. Leer = Mails nur im Log */
  smtpUrl: process.env.EMAIL_SMTP_URL || "",
  /** Schlüssel für Mail-Eingang (/api/intern/mail), mind. 32 Zeichen. Gleicher Wert im Mail-Worker (deploy/email-worker.js) */
  internSecret: process.env.INTERN_SECRET || "",
  /** Wer Anfragen sieht und beantwortet: E-Mail-Adressen, mit Komma getrennt. Anmeldung per Link an diese Adresse */
  admins: list(process.env.SUPPORT_ADMINS),
  /** Notzugang: geheimer Schlüssel (mind. 32 Zeichen) statt Anmelde-Link, meldet als erste Adresse aus SUPPORT_ADMINS an. Leer = aus */
  adminKey: process.env.SUPPORT_ADMIN_KEY || "",
  /** Discord-Tickets (optional, discord/bot.ts): Bot-Token. Leer = aus */
  discordToken: process.env.DISCORD_BOT_TOKEN || "",
  /** Kanal mit dem Knopf „Ticket öffnen“, darin entstehen die privaten Threads */
  discordChannel: (process.env.DISCORD_TICKET_CHANNEL || "").trim(),
  /** Rolle des Teams: wird im Thread erwähnt, ihre Nachrichten zählen als Support. Leer = alle als Kunde */
  discordTeamRole: (process.env.DISCORD_TEAM_ROLE || "").trim(),
  /** Sprache der Bot-Texte in Discord */
  discordLang: (process.env.DISCORD_LANG === "de" ? "de" : "en") as "de" | "en",
  /** Anmelden mit Google (optional). Leer = kein Knopf. Redirect-URI: <PUBLIC_URL>/api/auth/oauth/google/callback */
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
  /** Anmelden mit GitHub (optional). Callback-URL: <PUBLIC_URL>/api/auth/oauth/github/callback */
  githubClientId: process.env.GITHUB_CLIENT_ID || "",
  githubClientSecret: process.env.GITHUB_CLIENT_SECRET || "",
  /** Eigener OpenID-Connect-Anbieter (optional, z. B. Keycloak, Authentik). Issuer ohne /.well-known/… */
  oidcIssuer: url(process.env.OIDC_ISSUER, ""),
  oidcClientId: process.env.OIDC_CLIENT_ID || "",
  oidcClientSecret: process.env.OIDC_CLIENT_SECRET || "",
  /** Text auf dem Knopf, z. B. "Company SSO" */
  oidcName: (process.env.OIDC_NAME || "SSO").trim(),
  /** Ordner mit der fertigen Web-App */
  webDist: process.env.WEB_DIST || new URL("../../web/dist", import.meta.url).pathname,
  /** Hilfe-Artikel (Markdown) */
  contentDir: process.env.CONTENT_DIR || new URL("../../../content", import.meta.url).pathname,
  prod,
  /** Sitzung: 30 Tage, Anmelde-Link 15 Minuten */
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

/** steht in SUPPORT_ADMINS (.env): immer Admin. Rolle für alle anderen: team.ts, roleOf */
export const isEnvAdmin = (email: string | null | undefined) => !!email && config.admins.includes(email.trim().toLowerCase());
