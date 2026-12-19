/** Kleiner Client für den Support-Server (gleiche Adresse, Cookie-Anmeldung) */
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
    throw new ApiError(navigator.onLine ? "Keine Verbindung zum Server." : "Du bist offline.", 0);
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError((data as { error?: string }).error || `Fehler ${res.status}`, res.status);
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
