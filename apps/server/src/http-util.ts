import { errorEn } from "./errors-en";
export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { "cache-control": "no-store", ...headers } });

/** Fehler als JSON: deutsch (error) und, wenn bekannt, englisch (errorEn, siehe errors-en.ts) */
export const err = (message: string, status: number, headers: Record<string, string> = {}) =>
  json({ error: message, errorEn: errorEn(message) }, status, headers);

export async function body<T = Record<string, unknown>>(req: Request, maxBytes = 5_000_000): Promise<T | null> {
  const len = Number(req.headers.get("content-length") || 0);
  if (len > maxBytes) return null;
  // Stück für Stück lesen und bei der Grenze abbrechen: ohne Content-Length (chunked) würde req.text() sonst
  // bis maxRequestBodySize (45 MB) in den Speicher laden, bevor geprüft wird (Audit 01.12.2026)
  const text = await readLimited(req, maxBytes);
  if (text === null) return null;
  try {
    const data = JSON.parse(text);
    return data && typeof data === "object" ? (data as T) : null;
  } catch {
    return null;
  }
}

/** Body als Text, höchstens maxBytes. null = zu groß (Rest wird verworfen) */
export async function readLimited(req: Request, maxBytes: number): Promise<string | null> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);
