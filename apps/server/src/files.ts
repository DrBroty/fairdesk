// Attachments from "Report a problem": images (PNG, JPG, WebP, GIF) and PDF. Stored in Postgres (in the backup), no third-party service.
// Address /api/dateien/<key>: key is random (32 bytes) and only appears in requests you may see.
// The type is checked by the first bytes, not the name. SVG/HTML never pass (they could contain scripts).
import { randomToken } from "./crypto";
import { decryptBytes, decryptField, encryptBytes, encryptField, currentVersion } from "./datacrypt";
import { sql } from "./db";

export const MAX_FILES = 3;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 10 * 1024 * 1024;

export interface NewFile { name: string; type: string; data: Uint8Array }
export interface FileInfo { key: string; name: string; type: string; size: number }

/** real type from the first bytes, otherwise null */
export function sniffType(b: Uint8Array): string | null {
  const s = (i: number, str: string) => [...str].every((c, j) => b[i + j] === c.charCodeAt(0));
  if (b.length >= 8 && b[0] === 0x89 && s(1, "PNG")) return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 6 && (s(0, "GIF87a") || s(0, "GIF89a"))) return "image/gif";
  if (b.length >= 12 && s(0, "RIFF") && s(8, "WEBP")) return "image/webp";
  if (b.length >= 5 && s(0, "%PDF-")) return "application/pdf";
  return null;
}

const cleanName = (n: string) => n.replace(/[\u0000-\u001f\u007f/\\"<>:|?*]+/g, "_").trim().slice(0, 100) || "datei";

/** Check attachments from the form ({ name, data: base64 }). Error text or list */
export function parseFiles(raw: unknown): { error: string } | { files: NewFile[] } {
  if (raw === undefined || raw === null) return { files: [] };
  if (!Array.isArray(raw)) return { error: "Anhänge kaputt." };
  if (raw.length > MAX_FILES) return { error: `Höchstens ${MAX_FILES} Anhänge.` };
  const files: NewFile[] = [];
  let total = 0;
  for (const f of raw) {
    const name = typeof f?.name === "string" ? f.name : "";
    const b64 = typeof f?.data === "string" ? f.data : "";
    if (!b64 || b64.length > Math.ceil((MAX_FILE_BYTES * 4) / 3) + 8) return { error: "Ein Anhang ist zu groß (höchstens 5 MB)." };
    let data: Uint8Array;
    try {
      data = Uint8Array.from(Buffer.from(b64, "base64"));
    } catch {
      return { error: "Anhänge kaputt." };
    }
    if (!data.length) return { error: "Ein Anhang ist leer." };
    if (data.length > MAX_FILE_BYTES) return { error: "Ein Anhang ist zu groß (höchstens 5 MB)." };
    total += data.length;
    if (total > MAX_TOTAL_BYTES) return { error: "Anhänge zusammen höchstens 10 MB." };
    const type = sniffType(data);
    if (!type) return { error: "Nur Bilder (PNG, JPG, WebP, GIF) und PDF." };
    files.push({ name: cleanName(name), type, data });
  }
  return { files };
}

export async function saveFiles(ticketId: string, messageId: string, files: NewFile[]): Promise<void> {
  for (const f of files) {
    const id = crypto.randomUUID();
    await sql`
      INSERT INTO support.files (id, ticket_id, message_id, key, name, type, size, data, enc_v)
      VALUES (${id}, ${ticketId}, ${messageId}, ${randomToken(32)}, ${encryptField(f.name, `files:${id}:name`)}, ${f.type}, ${f.data.length},
              ${encryptBytes(f.data, `files:${id}:data`)}, ${currentVersion()})`;
  }
}

/** attachments per message of a request */
export async function filesOf(ticketId: string): Promise<Map<string, FileInfo[]>> {
  const rows = (await sql`
    SELECT id, message_id, key, name, type, size, enc_v FROM support.files WHERE ticket_id = ${ticketId} ORDER BY created_at`) as (FileInfo & { id: string; message_id: string; enc_v: number })[];
  const map = new Map<string, FileInfo[]>();
  for (const r of rows) {
    const list = map.get(r.message_id) ?? [];
    list.push({ key: r.key, name: r.enc_v > 0 ? decryptField(r.name, `files:${r.id}:name`) : r.name, type: r.type, size: r.size });
    map.set(r.message_id, list);
  }
  return map;
}

/** GET /api/dateien/<key> */
export async function serveFile(key: string): Promise<Response> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(key)) return new Response("Nicht gefunden", { status: 404 });
  const [f] = (await sql`SELECT id, name, type, data, enc_v FROM support.files WHERE key = ${key}`) as { id: string; name: string; type: string; data: Uint8Array; enc_v: number }[];
  if (!f) return new Response("Nicht gefunden", { status: 404 });
  const inline = f.type.startsWith("image/");
  const name = f.enc_v > 0 ? decryptField(f.name, `files:${f.id}:name`) : f.name;
  const data = f.enc_v > 0 ? decryptBytes(f.data, `files:${f.id}:data`) : f.data;
  return new Response(data, {
    headers: {
      "content-type": f.type,
      "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name)}`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
      "cache-control": "private, max-age=86400",
      "referrer-policy": "no-referrer",
      "x-robots-tag": "noindex, nofollow, noarchive, nosnippet",
    },
  });
}
