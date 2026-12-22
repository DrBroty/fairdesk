/** Small client for the support server (same address, cookie sign-in) */
import { LANG, t } from "@/utils/i18n";

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

/** The server says "not signed in" or "not allowed" although the page thought otherwise: auth.tsx checks again */
export const SESSION_CHANGED = "support-session";

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(path, {
      ...rest,
      method: rest.method ?? (json !== undefined ? "POST" : "GET"),
      credentials: "same-origin",
      headers: { ...(json !== undefined ? { "content-type": "application/json" } : {}), ...(rest.headers ?? {}) },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiError(navigator.onLine ? t("Keine Verbindung zum Server.", "No connection to the server.") : t("Du bist offline.", "You are offline."), 0);
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; errorEn?: string };
  if (!res.ok) {
    // the server sends German and (if known) English, see errors-en.ts
    const e = data as { error?: string; errorEn?: string };
    if ((res.status === 401 && !path.startsWith("/api/auth/")) || (res.status === 403 && path.startsWith("/api/admin/"))) window.dispatchEvent(new Event(SESSION_CHANGED));
    throw new ApiError((LANG === "en" && e.errorEn) || e.error || t(`Fehler ${res.status}`, `Error ${res.status}`), res.status);
  }
  return data;
}

export interface Config {
  productName: string;
  productDescription: string;
  statusUrl: string;
  imprintUrl: string;
  privacyUrl: string;
  sourceUrl: string;
  appUrl: string;
  supportEmail: string;
  /** buttons on /anmelden (Google, GitHub, OIDC), empty = mail link only */
  loginProviders: { id: string; name: string }[];
}

let configPromise: Promise<Config> | null = null;
export function getConfig() {
  configPromise ??= api<Config>("/api/config").catch((e) => {
    configPromise = null;
    throw e;
  });
  return configPromise;
}
