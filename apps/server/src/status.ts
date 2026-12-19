// Störungs-Banner: liest die eigene Statusseite (Uptime Kuma, STATUS_SOURCE) und meldet, ob die App gerade Probleme hat.
// Nur Gruppen, deren Name STATUS_GROUP enthält (Standard: alle): auf der Statusseite stehen auch andere Projekte.
// 2 Minuten gemerkt. Statusseite nicht erreichbar = kein Banner (lieber still als falscher Alarm).
import { config } from "./config";

export interface StatusInfo { problem: boolean; down: string[]; maintenance: boolean; incident: string | null }
const OK: StatusInfo = { problem: false, down: [], maintenance: false, incident: null };

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
let cache: { at: number; info: StatusInfo } | null = null;
export const resetStatusCache = () => (cache = null);

/** https://status.x/status/<slug> → API-Adressen von Uptime Kuma */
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
// style: info | warning | danger | primary | light | dark. Nur warning/danger ist eine Störung,
// „info“ ist z. B. „Die App ist umgezogen“ (angeheftet) und darf kein Banner auslösen.
interface KumaIncident { title?: string; content?: string; style?: string; active?: boolean }
interface KumaBeats { heartbeatList?: Record<string, { status: number }[]> }

/** reine Auswertung (getestet) */
export function evaluate(page: KumaPage, beats: KumaBeats, group: string): StatusInfo {
  const g = group.trim().toLowerCase();
  const groups = (page.publicGroupList ?? []).filter((x) => (x.name ?? "").toLowerCase().includes(g));
  const down: string[] = [];
  for (const grp of groups) {
    for (const m of grp.monitorList ?? []) {
      const list = beats.heartbeatList?.[String(m.id)] ?? [];
      const last = list[list.length - 1];
      // 0 = ausgefallen (1 = läuft, 2 = prüft noch, 3 = Wartung)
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
