// Feldverschlüsselung (AES-256-GCM), 
// Schlüssel nur in der Umgebung (.env), nie in der Datenbank:
//   DATA_KEY          aktueller Schlüssel, 32 Byte Base64 (`openssl rand -base64 32`)
//   DATA_KEY_VERSION  Nummer des aktuellen Schlüssels, Standard 1
//   DATA_KEY_V<n>     frühere Schlüssel (Rotation), damit alte Werte lesbar bleiben
//   DATA_INDEX_KEY    eigener Schlüssel für den Blind-Index (Suche nach Mail-Adresse), 32 Byte Base64
// Text: `v<Version>:<Base64url(IV 12 | Tag 16 | Chiffre)>`. Dateien: 2 Byte Version + IV + Tag + Chiffre.
// Der Kontext (`aad`, z. B. `messages:<id>:body`) ist gebunden: in eine andere Zeile kopiert lässt sich der Wert nicht lesen.
// Fehlt der Schlüssel, wirft jede Funktion. Es gibt nie einen Klartext-Ersatz.
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

export class DataKeyError extends Error {}

function parseKey(raw: string | undefined, name: string): Buffer {
  if (!raw) throw new DataKeyError(`${name} fehlt. Erzeugen mit: openssl rand -base64 32`);
  const key = Buffer.from(raw.trim(), "base64");
  if (key.length !== 32) throw new DataKeyError(`${name} muss 32 Byte (Base64) lang sein`);
  return key;
}

export function currentVersion(): number {
  const v = Number(process.env.DATA_KEY_VERSION ?? "1");
  if (!Number.isInteger(v) || v < 1 || v > 9999) throw new DataKeyError("DATA_KEY_VERSION ungültig");
  return v;
}

function keyFor(version: number): Buffer {
  if (version === currentVersion()) return parseKey(process.env.DATA_KEY, "DATA_KEY");
  return parseKey(process.env[`DATA_KEY_V${version}`], `DATA_KEY_V${version}`);
}

/** Beim Start prüfen: beide Schlüssel gesetzt und gültig. Wirft sonst. */
export function assertDataKeys(): void {
  keyFor(currentVersion());
  parseKey(process.env.DATA_INDEX_KEY, "DATA_INDEX_KEY");
}

function seal(plain: Buffer, aad: string): { version: number; body: Buffer } {
  const version = currentVersion();
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keyFor(version), iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return { version, body: Buffer.concat([iv, c.getAuthTag(), ct]) };
}

function open(version: number, raw: Buffer, aad: string): Buffer {
  if (raw.length < 28) throw new DataKeyError("Verschlüsselter Wert ist beschädigt");
  const d = createDecipheriv("aes-256-gcm", keyFor(version), raw.subarray(0, 12));
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(raw.subarray(12, 28));
  try {
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]);
  } catch {
    throw new DataKeyError("Entschlüsseln fehlgeschlagen (falscher Schlüssel oder Wert verändert)");
  }
}

export function encryptField(plain: string, aad: string): string {
  const { version, body } = seal(Buffer.from(plain, "utf8"), aad);
  return `v${version}:${body.toString("base64url")}`;
}

export function decryptField(value: string, aad: string): string {
  const m = /^v(\d{1,4}):(.+)$/.exec(value);
  if (!m) throw new DataKeyError("Kein verschlüsselter Wert");
  return open(Number(m[1]), Buffer.from(m[2]!, "base64url"), aad).toString("utf8");
}

export function encryptBytes(plain: Uint8Array, aad: string): Buffer {
  const { version, body } = seal(Buffer.from(plain), aad);
  const head = Buffer.alloc(2);
  head.writeUInt16BE(version);
  return Buffer.concat([head, body]);
}

export function decryptBytes(value: Uint8Array, aad: string): Buffer {
  const buf = Buffer.from(value);
  if (buf.length < 30) throw new DataKeyError("Verschlüsselte Datei ist beschädigt");
  return open(buf.readUInt16BE(0), buf.subarray(2), aad);
}

/** Blind-Index: gleiche Adresse → gleicher Wert (HMAC-SHA256), ohne dass die Adresse lesbar ist. Für Suche „genau diese Adresse“. */
export function blindIndex(value: string): string {
  return createHmac("sha256", parseKey(process.env.DATA_INDEX_KEY, "DATA_INDEX_KEY")).update(value.trim().toLowerCase()).digest("base64url");
}
