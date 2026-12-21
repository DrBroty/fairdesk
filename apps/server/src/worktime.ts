// Working time arithmetic (for SLA deadlines, sla.ts). No database or settings, so it can be tested on its own.
// All times are milliseconds (UTC). Daylight saving: start and end are always local time in `tz`.

export interface WorkHours {
  /** weekdays, 1 = Monday … 7 = Sunday */
  days: number[];
  /** local time "HH:MM", from < to */
  from: string;
  to: string;
  /** IANA time zone, e.g. Europe/Berlin */
  tz: string;
}

const DAY = 86_400_000;
/** safety stop: nobody plans further than 20 years ahead */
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

/** offset of local time to UTC in ms */
function offset(ts: number, tz: string) {
  const p: Record<string, number> = {};
  for (const x of formatter(tz).formatToParts(ts)) p[x.type] = Number(x.value);
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!) - Math.floor(ts / 1000) * 1000;
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** local time (days since 1970 + minutes) → point in time */
function local(day: number, min: number, tz: string) {
  const guess = day * DAY + min * 60_000;
  const first = guess - offset(guess, tz);
  return guess - offset(first, tz);
}

// Cache the working window per day: Intl is slow, and the list computes many requests over the same days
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
    // 1 Jan 1970 was a Thursday (4)
    const weekday = ((((day + 3) % 7) + 7) % 7) + 1;
    w = h.days.includes(weekday) ? [local(day, minutes(h.from), h.tz), local(day, minutes(h.to), h.tz)] : null;
    m.set(day, w);
  }
  return w;
}

/** working time between two points in time. hours = null: around the clock */
export function workBetween(from: number, to: number, hours: WorkHours | null): number {
  if (to <= from) return 0;
  if (!hours) return to - from;
  let sum = 0;
  // one day earlier and later: local time can be up to 14 hours off
  const last = Math.floor(to / DAY) + 1;
  for (let d = Math.floor(from / DAY) - 1; d <= last; d++) {
    const w = windowOf(d, hours);
    if (w) sum += Math.max(0, Math.min(to, w[1]) - Math.max(from, w[0]));
  }
  return sum;
}

/** point in time at which this much working time has passed since `from` */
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
  /** Due date. null = the clock is stopped and the deadline has not passed yet */
  dueAt: number | null;
  over: boolean;
  /** remaining working time in ms (0 if overdue) */
  left: number;
}

/**
 * Deadline across several runs: the clock only runs in `runs` (in between, support waits for the customer).
 * `running`: the last run is still going, its end is now.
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
