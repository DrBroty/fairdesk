/** Kleiner Client für den Support-Server (gleiche Adresse, Cookie-Anmeldung) */
import { LANG, t } from "@/utils/i18n";

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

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
    // Server schickt Deutsch und (wenn bekannt) Englisch, siehe errors-en.ts
    const e = data as { error?: string; errorEn?: string };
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
  /** Knöpfe auf /anmelden (Google, GitHub, OIDC), leer = nur Mail-Link */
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
