import { describe, expect, test } from "bun:test";
import { checkFormToken, countLinks, Limiter, MAX_FORM_AGE_MS, MIN_FILL_MS, newFormToken } from "./spam";

describe("Spam-Schutz", () => {
  test("Formular-Schein: zu schnell, gut, zu alt, gefälscht", () => {
    const now = Date.now();
    const t = newFormToken(now);
    expect(checkFormToken(t, now + 100)).toBe("zu schnell");
    expect(checkFormToken(t, now + MIN_FILL_MS + 1)).toBeNull();
    expect(checkFormToken(t, now + MAX_FORM_AGE_MS + 1)).toBe("zu alt");
    expect(checkFormToken(`${now - 60_000}.${t.split(".")[1]}`, now)).toBe("Schein falsch");
    expect(checkFormToken(undefined, now)).toBe("kein Schein");
  });

  test("Grenze mit Zeitfenster", () => {
    const l = new Limiter(2, 1000);
    expect(l.take("a", 0)).toBe(true);
    expect(l.take("a", 10)).toBe(true);
    expect(l.take("a", 20)).toBe(false);
    expect(l.take("b", 20)).toBe(true);
    expect(l.take("a", 1500)).toBe(true);
  });

  test("Links zählen", () => {
    expect(countLinks("siehe https://a.de und www.b.de, nicht c.de")).toBe(2);
  });
});
