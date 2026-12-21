// Outage banner: reads your own status page (Uptime Kuma, STATUS_SOURCE) and reports whether the app has problems right now.
// Only groups whose name contains STATUS_GROUP (default: all): a status page may also list other projects.
// Cached for 2 minutes. Status page unreachable = no banner (better silent than a false alarm).
import { config } from "./config";

export interface StatusInfo { problem: boolean; down: string[]; maintenance: boolean; incident: string | null }
const OK: StatusInfo = { problem: false, down: [], maintenance: false, incident: null };

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
let cache: { at: number; info: StatusInfo } | null = null;
export const resetStatusCache = () => (cache = null);

/** https://status.x/status/<slug> → API addresses of Uptime Kuma */
export function kumaUrls(statusUrl: string) {
  const m = statusUrl.match(/^(https?:\/\/[^/]+)\/status\/([\w-]+)\/?$/);
  return m ? { page: `${m[1]}/api/status-page/${m[2]}`, beats: `${m[1]}/api/status-page/heartbeat/${m[2]}` } : null;
}

interface KumaPage {
  incidents?: KumaIncident[];
  incident?: KumaIncident | null;
  publicGroupList?: { name?: string; monitorList?: { id: number; name?: string }[] }[];
  maintenanceList?: unknown[];
}
// style: info | warning | danger | primary | light | dark. Only warning/danger is an outage,
// "info" is e.g. a pinned "We have moved" and must not trigger a banner.
interface KumaIncident { title?: string; content?: string; style?: string; active?: boolean }
interface KumaBeats { heartbeatList?: Record<string, { status: number }[]> }

/** pure evaluation (tested) */
export function evaluate(page: KumaPage, beats: KumaBeats, group: string): StatusInfo {
  const g = group.trim().toLowerCase();
  const groups = (page.publicGroupList ?? []).filter((x) => (x.name ?? "").toLowerCase().includes(g));
  const down: string[] = [];
  for (const grp of groups) {
    for (const m of grp.monitorList ?? []) {
      const list = beats.heartbeatList?.[String(m.id)] ?? [];
      const last = list[list.length - 1];
      // 0 = down (1 = up, 2 = pending, 3 = maintenance)
      if (last?.status === 0) down.push((m.name ?? "Dienst").trim());
    }
  }
  const incidents = [...(page.incidents ?? []), ...(page.incident ? [page.incident] : [])];
  const inc = incidents.find(
    (i) => i.active !== false && (i.style === "danger" || i.style === "warning") && `${i.title ?? ""} ${i.content ?? ""}`.toLowerCase().includes(g),
  );
  const maintenance = groups.some((grp) =>
    (grp.monitorList ?? []).some((m) => (beats.heartbeatList?.[String(m.id)] ?? []).at(-1)?.status === 3),
  );
  const incident = inc?.title?.trim().slice(0, 200) || null;
  return { problem: down.length > 0 || !!incident || maintenance, down, maintenance, incident };
}

export async function statusInfo(f: Fetch = fetch): Promise<StatusInfo> {
  if (cache && Date.now() - cache.at < 2 * 60 * 1000) return cache.info;
  const urls = kumaUrls(config.statusSource) ?? kumaUrls(config.statusUrl);
  let info = OK;
  if (urls) {
    try {
      const [p, b] = await Promise.all([
        f(urls.page, { signal: AbortSignal.timeout(4_000) }),
        f(urls.beats, { signal: AbortSignal.timeout(4_000) }),
      ]);
      if (p.ok && b.ok) info = evaluate((await p.json()) as KumaPage, (await b.json()) as KumaBeats, config.statusGroup);
    } catch (e) {
      console.info("support: Statusseite nicht erreichbar", e instanceof Error ? e.message : e);
    }
  }
  cache = { at: Date.now(), info };
  return info;
}
