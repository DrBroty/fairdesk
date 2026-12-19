export function randomToken(bytes = 32) {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString("base64url");
}

/** Vergleich ohne Zeit-Unterschied (für Schlüssel) */
export function safeEqual(a: string, b: string | null) {
  if (!a || !b) return false;
  const x = new Bun.CryptoHasher("sha256").update(a).digest();
  const y = new Bun.CryptoHasher("sha256").update(b).digest();
  return crypto.timingSafeEqual(x, y);
}

export function sha256(value: string) {
  return new Bun.CryptoHasher("sha256").update(value).digest("base64url");
}
