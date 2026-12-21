// Team mit Rollen, im Postfach unter /admin/team einstellbar (nur Admins).
//   admin   darf alles: Team, SLA, Kategorien, Textbausteine, Anfragen löschen
//   agent   beantwortet Anfragen: antworten, Notizen, Status, Priorität, Thema
//   viewer  darf nur ansehen
// Adressen aus SUPPORT_ADMINS (.env) sind immer Admin und in der App nicht änderbar: so sperrt sich niemand aus.
import { config, isEnvAdmin } from "./config";
import { sql } from "./db";

export const ROLES = ["admin", "agent", "viewer"] as const;
export type Role = (typeof ROLES)[number];
export const isRole = (v: unknown): v is Role => typeof v === "string" && (ROLES as readonly string[]).includes(v);
export const MAX_TEAM = 200;

const norm = (email: string) => email.trim().toLowerCase();

/** Rolle zu einer Mail-Adresse, null = nicht im Team */
export async function roleOf(emailRaw: string): Promise<Role | null> {
  const email = norm(emailRaw);
  if (!email) return null;
  if (isEnvAdmin(email)) return "admin";
  const [r] = (await sql`SELECT role FROM support.team WHERE email = ${email}`) as { role: string }[];
  return r && isRole(r.role) ? r.role : null;
}

/**
 * Darf diese Rolle das? Einzige Stelle für Rechte im Postfach (api.ts, handleAdmin).
 * Alles, was hier nicht ausdrücklich erlaubt ist, darf nur ein Admin.
 */
export function allowed(role: Role, method: string, path: string): boolean {
  if (role === "admin") return true;
  if (path === "/api/admin/team" || path.startsWith("/api/admin/team/")) return false;
  if (method === "GET") return true;
  if (role !== "agent") return false;
  return (method === "POST" && /^\/api\/admin\/anfragen\/[^/]+\/antworten$/.test(path)) || (method === "PATCH" && /^\/api\/admin\/anfragen\/[^/]+$/.test(path));
}

export interface Member {
  email: string;
  role: Role;
  /** steht in SUPPORT_ADMINS, hier nicht änderbar */
  fixed: boolean;
  lastSeenAt: Date | null;
}

export async function listTeam(): Promise<Member[]> {
  const rows = (await sql`SELECT email, role FROM support.team ORDER BY email`) as { email: string; role: Role }[];
  const seen = (await sql`SELECT email, last_seen_at FROM support.users WHERE id LIKE 'admin:%'`) as { email: string; last_seen_at: Date }[];
  const last = new Map(seen.map((s) => [s.email, s.last_seen_at]));
  return [
    ...config.admins.map((email) => ({ email, role: "admin" as const, fixed: true })),
    ...rows.filter((r) => !isEnvAdmin(r.email)).map((r) => ({ ...r, fixed: false })),
  ].map((m) => ({ ...m, lastSeenAt: last.get(m.email) ?? null }));
}

/** hinzufügen oder Rolle ändern. Fehlertext oder null */
export async function saveMember(emailRaw: string, role: Role): Promise<string | null> {
  const email = norm(emailRaw);
  if (isEnvAdmin(email)) return "Diese Adresse steht in SUPPORT_ADMINS und ist immer Admin.";
  const [{ n }] = (await sql`SELECT count(*)::int AS n FROM support.team WHERE email <> ${email}`) as [{ n: number }];
  if (n >= MAX_TEAM) return `Höchstens ${MAX_TEAM} Personen im Team.`;
  await sql`INSERT INTO support.team (email, role) VALUES (${email}, ${role}) ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role`;
  return null;
}

/** entfernen: Zugang und offene Anmeldungen sind sofort weg */
export async function removeMember(emailRaw: string): Promise<string | null> {
  const email = norm(emailRaw);
  if (isEnvAdmin(email)) return "Diese Adresse steht in SUPPORT_ADMINS und ist immer Admin.";
  const gone = await sql`DELETE FROM support.team WHERE email = ${email} RETURNING email`;
  if (!gone.length) return "Diese Person ist nicht im Team.";
  await sql`DELETE FROM support.sessions WHERE user_id = ${`admin:${email}`}`;
  await sql`DELETE FROM support.login_links WHERE email = ${email}`;
  return null;
}

/** wer Hinweis-Mails bekommt: Admins und Agenten, nicht wer nur liest */
export async function notifyList(): Promise<string[]> {
  const rows = (await sql`SELECT email FROM support.team WHERE role IN ('admin', 'agent') ORDER BY email`) as { email: string }[];
  return [...new Set([...config.admins, ...rows.map((r) => r.email)])];
}
