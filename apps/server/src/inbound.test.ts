import { describe, expect, test } from "bun:test";
import { senderVerified } from "./inbound";

describe("senderVerified (Audit 01.12.2026)", () => {
  const from = "lena@gmx.de";
  test("mit Mail-API-Ergebnis zählt nur pass + passendes headerFrom", () => {
    expect(senderVerified(from, "lena@gmx.de", { dmarc: "pass", headerFrom: "Lena@gmx.de" })).toBe(true);
    expect(senderVerified(from, "lena@gmx.de", { dmarc: "pass", headerFrom: null })).toBe(true);
    expect(senderVerified(from, "lena@gmx.de", { dmarc: "pass", headerFrom: "x@boese.example" })).toBe(false);
    for (const dmarc of [null, "none", "fail", "temperror", "permerror"])
      expect(senderVerified(from, "bounce@gmx.de", { dmarc, headerFrom: from })).toBe(false);
  });
  test("ohne Feld (alte Mail-API): Umschlag aus derselben Domain", () => {
    expect(senderVerified(from, "bounce@gmx.de", null)).toBe(true);
    expect(senderVerified(from, "bounce@mail.gmx.de", null)).toBe(false);
    expect(senderVerified(from, "", null)).toBe(false);
  });
  test("mehr als eine From-Zeile: nie", () => {
    expect(senderVerified(from, from, { dmarc: "pass", headerFrom: from }, 2)).toBe(false);
  });
});
