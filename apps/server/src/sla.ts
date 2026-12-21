// SLA: Priorität je Anfrage, Fristen für die erste Antwort und die Lösung, im Postfach unter /admin/sla einstellbar (nur Admins).
// Fristen werden nie gespeichert, sondern immer aus Eingang, Pausen und Einstellung gerechnet: Änderungen gelten sofort für alle offenen Anfragen.
// Die Uhr läuft nur, solange die Anfrage offen ist. „Beantwortet“ = der Kunde ist dran, die Uhr steht.
import { config } from "./config";
import { decryptField } from "./datacrypt";
import { sql } from "./db";
import { notifyAdminsText, tag, type Ticket } from "./tickets";
import { clock, isTimeZone, type WorkHours } from "./worktime";

export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const isPriority = (v: unknown): v is Priority => typeof v === "string" && (PRIORITIES as readonly string[]).includes(v);

/** Minuten, null = keine Frist */
export interface Target {
  first: number | null;
  resolve: number | null;
}
export interface SlaSettings {
  enabled: boolean;
  targets: Record<Priority, Target>;
  /** null = rund um die Uhr */
  hours: WorkHours | null;
}

const h = (n: number) => n * 60;
const DEFAULTS: SlaSettings = {
  enabled: false,
  targets: {
    low: { first: h(24), resolve: h(80) },
    normal: { first: h(8), resolve: h(40) },
    high: { first: h(4), resolve: h(16) },
    urgent: { first: h(1), resolve: h(8) },
  },
  hours: null,
};
/** längste Frist: 1 Jahr */
const MAX_MINUTES = h(24 * 365);

export async function slaSettings(): Promise<SlaSettings> {
  const [r] = (await sql`SELECT value FROM support.settings WHERE key = 'sla'`) as { value: SlaSettings }[];
  return r?.value ?? DEFAULTS;
}

const isTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** Eingabe prüfen und speichern. Fehlertext oder die neue Einstellung */
export async function saveSla(raw: unknown): Promise<{ error: string } | { settings: SlaSettings }> {
  const d = (raw ?? {}) as { enabled?: unknown; targets?: Record<string, { first?: unknown; resolve?: unknown } | undefined>; hours?: Record<string, unknown> | null };
  const targets = {} as Record<Priority, Target>;
  for (const p of PRIORITIES) {
    const one = { first: null, resolve: null } as Target;
    for (const k of ["first", "resolve"] as const) {
      const v = d.targets?.[p]?.[k] ?? null;
      if (v === null) continue;
      if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > MAX_MINUTES) return { error: "Bitte Fristen zwischen 1 Minute und 1 Jahr eingeben." };
      one[k] = v;
    }
    if (one.first !== null && one.resolve !== null && one.first > one.resolve) return { error: "Die Frist für die Lösung muss mindestens so lang sein wie die für die erste Antwort." };
    targets[p] = one;
  }
  let hours: WorkHours | null = null;
  if (d.hours) {
    const { days, from, to, tz } = d.hours;
    const list = Array.isArray(days) ? [...new Set(days)].filter((x): x is number => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 7).sort() : [];
    if (!list.length) return { error: "Bitte mindestens einen Arbeitstag auswählen." };
    if (!isTime(from) || !isTime(to) || from >= to) return { error: "Das Ende der Arbeitszeit muss nach dem Beginn liegen." };
    if (typeof tz !== "string" || !tz || tz.length > 60 || !isTimeZone(tz)) return { error: "Diese Zeitzone gibt es nicht." };
    hours = { days: list, from, to, tz };
  }
  const settings: SlaSettings = { enabled: d.enabled === true, targets, hours };
  await sql`INSERT INTO support.settings (key, value) VALUES ('sla', ${settings}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
  return { settings };
}

/** Priorität ändern. Hinweise dürfen danach neu kommen, die Fristen sind ja andere. */
export async function setPriority(ticketId: string, priority: Priority) {
  await sql`UPDATE support.tickets SET priority = ${priority}, sla_sent = '{}' WHERE id = ${ticketId} AND priority <> ${priority}`;
}

/** ok = läuft, soon = letztes Viertel, over = vorbei, paused = Kunde ist dran, met/missed = erledigt (pünktlich / zu spät) */
export type SlaState = "ok" | "soon" | "over" | "paused" | "met" | "missed";
export interface SlaPart {
  state: SlaState;
  dueAt: Date | null;
}
export interface TicketSla {
  first: SlaPart | null;
  resolve: SlaPart | null;
}
type SlaTicket = Pick<Ticket, "status" | "priority" | "created_at" | "first_reply_at" | "paused_at" | "pauses">;

const ms = (d: Date | string) => new Date(d).getTime();

/** Zeiten, in denen die Uhr lief: ab Eingang, ohne Pausen, bis `end` */
function runsOf(t: SlaTicket, end: number): [number, number][] {
  const runs: [number, number][] = [];
  let start = ms(t.created_at);
  for (const [a, b] of [...t.pauses, ...(t.paused_at ? [[t.paused_at, new Date(end)] as const] : [])]) {
    if (ms(a) >= end) break;
    runs.push([start, ms(a)]);
    start = ms(b);
  }
  if (start < end || !runs.length) runs.push([start, end]);
  return runs;
}

/** Stand der Fristen einer Anfrage, null = SLA aus */
export function slaOf(t: SlaTicket, s: SlaSettings, now = Date.now()): TicketSla | null {
  if (!s.enabled) return null;
  const target = s.targets[t.priority];
  const part = (min: number | null, doneAt: number | null): SlaPart | null => {
    if (min === null) return null;
    const running = doneAt === null && t.status === "open";
    const c = clock(min * 60_000, runsOf(t, doneAt ?? now), running, s.hours);
    const dueAt = c.dueAt === null ? null : new Date(c.dueAt);
    if (doneAt !== null) return { state: c.over ? "missed" : "met", dueAt };
    if (c.over) return { state: "over", dueAt };
    if (!running) return { state: "paused", dueAt: null };
    return { state: c.left <= min * 15_000 ? "soon" : "ok", dueAt };
  };
  const closed = t.status === "closed";
  // ohne Antwort geschlossen: eine erste Antwort kommt nicht mehr
  const first = t.first_reply_at ? part(target.first, ms(t.first_reply_at)) : closed ? null : part(target.first, null);
  return { first, resolve: part(target.resolve, closed ? ms(t.paused_at ?? new Date(now)) : null) };
}

export interface NextDue extends SlaPart {
  kind: "first" | "resolve";
}
/** die Frist, die als Nächstes zählt (für die Liste), null = keine läuft */
export function nextDue(sla: TicketSla | null): NextDue | null {
  if (!sla) return null;
  const live = (["first", "resolve"] as const).flatMap((kind) => {
    const p = sla[kind];
    return p && p.dueAt && ["ok", "soon", "over"].includes(p.state) ? [{ kind, ...p }] : [];
  });
  return live.sort((a, b) => a.dueAt!.getTime() - b.dueAt!.getTime())[0] ?? null;
}

// ---------- Hinweis-Mails ----------

const PART_NAME = { first: "Erste Antwort", resolve: "Lösung" } as const;
const MAX_LINES = 50;

/** einmal prüfen: Fristen, die bald ablaufen oder vorbei sind, kommen als eine Mail ans Team. Jede Stufe nur einmal. Wirft nie. */
export async function slaOnce(now = Date.now()): Promise<number> {
  try {
    const s = await slaSettings();
    if (!s.enabled) return 0;
    const rows = (await sql`
      SELECT id, number::int AS number, subject, enc_v, status, priority, created_at, first_reply_at, paused_at, pauses, array_to_string(sla_sent, ',') AS sent
      FROM support.tickets WHERE status = 'open' ORDER BY created_at`) as (SlaTicket & { id: string; number: number; subject: string; enc_v: number; sent: string })[];
    const over: string[] = [];
    const soon: string[] = [];
    const marks = new Map<string, string[]>();
    for (const t of rows) {
      const sla = slaOf(t, s, now);
      const sent = new Set(t.sent ? t.sent.split(",") : []);
      for (const kind of ["first", "resolve"] as const) {
        const state = sla?.[kind]?.state;
        if (state !== "over" && state !== "soon") continue;
        if (sent.has(`${kind}:${state}`) || (state === "soon" && sent.has(`${kind}:over`))) continue;
        const subject = t.enc_v > 0 ? decryptField(t.subject, `tickets:${t.id}:subject`) : t.subject;
        (state === "over" ? over : soon).push(`${tag(t.number)} ${subject} (${PART_NAME[kind]})`);
        marks.set(t.id, [...(marks.get(t.id) ?? []), `${kind}:${state}`]);
      }
    }
    if (!marks.size) return 0;
    const title = over.length
      ? over.length === 1 ? `Frist abgelaufen: ${over[0]}` : `${over.length} Fristen abgelaufen`
      : soon.length === 1 ? `Frist läuft bald ab: ${soon[0]}` : `${soon.length} Fristen laufen bald ab`;
    const block = (head: string, list: string[]) =>
      list.length ? [[head, ...list.slice(0, MAX_LINES), ...(list.length > MAX_LINES ? [`und ${list.length - MAX_LINES} weitere`] : [])].join("\n")] : [];
    const text = [...block("Abgelaufen:", over), ...block("Läuft bald ab:", soon), "Zum Postfach:"].join("\n\n");
    const only = marks.size === 1 ? `/${[...marks.keys()][0]}` : "";
    if (!(await notifyAdminsText(title, text, `${config.publicUrl}/admin${only}`))) return -1;
    for (const [id, add] of marks) await sql`UPDATE support.tickets SET sla_sent = sla_sent || string_to_array(${add.join(",")}, ',') WHERE id = ${id}`;
    return over.length + soon.length;
  } catch (e) {
    console.error("support: SLA-Prüfung ging nicht", e);
    return -1;
  }
}

/** jede Minute prüfen. Geht keine Mail raus, erst nach 10 Minuten wieder. */
export function startSla() {
  const run = async () => {
    const n = await slaOnce();
    setTimeout(() => void run(), n < 0 ? 600_000 : 60_000);
  };
  setTimeout(() => void run(), 30_000);
}
