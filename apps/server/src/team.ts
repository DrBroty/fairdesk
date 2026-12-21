// Team with roles, managed in the inbox at /admin/team (admins only).
//   admin   may do everything: team, SLA, look, categories, canned replies, delete requests
//   agent   works on requests: answer, notes, status, priority, topic
//   viewer  may only look
// Addresses in SUPPORT_ADMINS (.env) are always admin and cannot be changed in the app, so nobody locks themselves out.
import { config, isEnvAdmin } from "./config";
import { sql } from "./db";

export const ROLES = ["admin", "agent", "viewer"] as const;
export type Role = (typeof ROLES)[number];
export const isRole = (v: unknown): v is Role => typeof v === "string" && (ROLES as readonly string[]).includes(v);
export const MAX_TEAM = 200;

const norm = (email: string) => email.trim().toLowerCase();

/** role of a mail address, null = not on the team */
export async function roleOf(emailRaw: string): Promise<Role | null> {
  const email = norm(emailRaw);
  if (!email) return null;
  if (isEnvAdmin(email)) return "admin";
  const [r] = (await sql`SELECT role FROM support.team WHERE email = ${email}`) as { role: string }[];
  return r && isRole(r.role) ? r.role : null;
}

/**
 * May this role do that? The only place for inbox permissions (api.ts, handleAdmin).
 * Whatever is not explicitly allowed here, only an admin may do.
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
  /** listed in SUPPORT_ADMINS, cannot be changed here */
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

/** add or change the role. Error text or null */
export async function saveMember(emailRaw: string, role: Role): Promise<string | null> {
  const email = norm(emailRaw);
  if (isEnvAdmin(email)) return "Diese Adresse steht in SUPPORT_ADMINS und ist immer Admin.";
  const [{ n }] = (await sql`SELECT count(*)::int AS n FROM support.team WHERE email <> ${email}`) as [{ n: number }];
  if (n >= MAX_TEAM) return `Höchstens ${MAX_TEAM} Personen im Team.`;
  await sql`INSERT INTO support.team (email, role) VALUES (${email}, ${role}) ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role`;
  return null;
}

/** remove: access and open sessions are gone immediately */
export async function removeMember(emailRaw: string): Promise<string | null> {
  const email = norm(emailRaw);
  if (isEnvAdmin(email)) return "Diese Adresse steht in SUPPORT_ADMINS und ist immer Admin.";
  const gone = await sql`DELETE FROM support.team WHERE email = ${email} RETURNING email`;
  if (!gone.length) return "Diese Person ist nicht im Team.";
  await sql`DELETE FROM support.sessions WHERE user_id = ${`admin:${email}`}`;
  await sql`DELETE FROM support.login_links WHERE email = ${email}`;
  return null;
}

/** who gets notification mails: admins and agents, not viewers */
export async function notifyList(): Promise<string[]> {
  const rows = (await sql`SELECT email FROM support.team WHERE role IN ('admin', 'agent') ORDER BY email`) as { email: string }[];
  return [...new Set([...config.admins, ...rows.map((r) => r.email)])];
}
