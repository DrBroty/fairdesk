// Rechnen mit Arbeitszeit (für SLA-Fristen, sla.ts). Ohne Datenbank und Einstellungen, damit es sich einzeln testen lässt.
// Alle Zeiten sind Millisekunden (UTC). Sommerzeit: Beginn und Ende gelten immer als Ortszeit in `tz`.

export interface WorkHours {
  /** Wochentage, 1 = Montag … 7 = Sonntag */
  days: number[];
  /** Ortszeit "HH:MM", from < to */
  from: string;
  to: string;
  /** IANA-Zeitzone, z. B. Europe/Berlin */
  tz: string;
}

const DAY = 86_400_000;
/** Notbremse: weiter als 20 Jahre rechnet niemand */
const MAX_DAYS = 366 * 20;

const formats = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string) {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    formats.set(tz, f);
  }
  return f;
}

export function isTimeZone(tz: string) {
  try {
    formatter(tz);
    return true;
  } catch {
    return false;
  }
}

/** Abstand der Ortszeit zu UTC in ms */
function offset(ts: number, tz: string) {
  const p: Record<string, number> = {};
  for (const x of formatter(tz).formatToParts(ts)) p[x.type] = Number(x.value);
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!) - Math.floor(ts / 1000) * 1000;
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Ortszeit (Tag seit 1970 + Minuten) → Zeitpunkt */
function local(day: number, min: number, tz: string) {
  const guess = day * DAY + min * 60_000;
  const first = guess - offset(guess, tz);
  return guess - offset(first, tz);
}

// Arbeitsfenster je Tag merken: Intl ist langsam, und die Liste rechnet viele Anfragen über dieselben Tage
const windows = new Map<string, Map<number, [number, number] | null>>();
function windowOf(day: number, h: WorkHours): [number, number] | null {
  const key = `${h.tz}|${h.days.join("")}|${h.from}|${h.to}`;
  let m = windows.get(key);
  if (!m) {
    if (windows.size > 20) windows.clear();
    windows.set(key, (m = new Map()));
  }
  let w = m.get(day);
  if (w === undefined) {
    // 1.1.1970 war ein Donnerstag (4)
    const weekday = ((((day + 3) % 7) + 7) % 7) + 1;
    w = h.days.includes(weekday) ? [local(day, minutes(h.from), h.tz), local(day, minutes(h.to), h.tz)] : null;
    m.set(day, w);
  }
  return w;
}

/** Arbeitszeit zwischen zwei Zeitpunkten. hours = null: rund um die Uhr */
export function workBetween(from: number, to: number, hours: WorkHours | null): number {
  if (to <= from) return 0;
  if (!hours) return to - from;
  let sum = 0;
  // einen Tag früher und später: die Ortszeit kann bis zu 14 Stunden daneben liegen
  const last = Math.floor(to / DAY) + 1;
  for (let d = Math.floor(from / DAY) - 1; d <= last; d++) {
    const w = windowOf(d, hours);
    if (w) sum += Math.max(0, Math.min(to, w[1]) - Math.max(from, w[0]));
  }
  return sum;
}

/** Zeitpunkt, an dem ab `from` so viel Arbeitszeit vergangen ist */
export function addWork(from: number, ms: number, hours: WorkHours | null): number {
  if (!hours) return from + ms;
  let left = ms;
  const first = Math.floor(from / DAY) - 1;
  for (let d = first; d < first + MAX_DAYS; d++) {
    const w = windowOf(d, hours);
    if (!w || w[1] <= from) continue;
    const start = Math.max(from, w[0]);
    if (w[1] - start >= left) return start + left;
    left -= w[1] - start;
  }
  return from + MAX_DAYS * DAY;
}

export interface Clock {
  /** Frist. null = Uhr steht und die Frist ist noch nicht um */
  dueAt: number | null;
  over: boolean;
  /** übrige Arbeitszeit in ms (0 wenn vorbei) */
  left: number;
}

/**
 * Frist über mehrere Laufzeiten: Die Uhr läuft nur in `runs` (dazwischen wartet der Support auf den Kunden).
 * `running`: das letzte Stück läuft noch, sein Ende ist jetzt.
 */
export function clock(target: number, runs: [number, number][], running: boolean, hours: WorkHours | null): Clock {
  let left = target;
  for (const [a, b] of runs) {
    const w = workBetween(a, b, hours);
    if (w > left) return { dueAt: addWork(a, left, hours), over: true, left: 0 };
    left -= w;
  }
  const end = runs.at(-1)?.[1];
  return { dueAt: running && end !== undefined ? addWork(end, left, hours) : null, over: false, left };
}
