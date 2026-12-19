import { beforeAll, describe, expect, test } from "bun:test";
import { blindIndex, DataKeyError, decryptBytes, decryptField, encryptBytes, encryptField } from "./datacrypt";

beforeAll(() => {
  process.env.DATA_KEY = Buffer.alloc(32, 1).toString("base64");
  process.env.DATA_INDEX_KEY = Buffer.alloc(32, 2).toString("base64");
  delete process.env.DATA_KEY_VERSION;
});

describe("Feldverschlüsselung", () => {
  test("Hin und zurück, jedes Mal anderer Wert", () => {
    const a = encryptField("Hallo Tim", "x:1");
    expect(a).toMatch(/^v1:/);
    expect(a).not.toContain("Hallo");
    expect(encryptField("Hallo Tim", "x:1")).not.toBe(a);
    expect(decryptField(a, "x:1")).toBe("Hallo Tim");
  });

  test("Kontext gebunden: in andere Zeile kopiert nicht lesbar", () => {
    expect(() => decryptField(encryptField("geheim", "messages:1:body"), "messages:2:body")).toThrow(DataKeyError);
  });

  test("verändert oder falscher Schlüssel → Fehler, nie Klartext", () => {
    const v = encryptField("geheim", "a");
    expect(() => decryptField(v.slice(0, -2) + "AA", "a")).toThrow(DataKeyError);
    const old = process.env.DATA_KEY;
    process.env.DATA_KEY = Buffer.alloc(32, 5).toString("base64");
    expect(() => decryptField(v, "a")).toThrow(DataKeyError);
    process.env.DATA_KEY = old;
    delete process.env.DATA_KEY;
    expect(() => encryptField("x", "a")).toThrow(DataKeyError);
    process.env.DATA_KEY = old;
  });

  test("Rotation: alte Version bleibt lesbar", () => {
    const v1 = encryptField("alt", "a");
    const k1 = process.env.DATA_KEY!;
    process.env.DATA_KEY_V1 = k1;
    process.env.DATA_KEY = Buffer.alloc(32, 9).toString("base64");
    process.env.DATA_KEY_VERSION = "2";
    expect(decryptField(v1, "a")).toBe("alt");
    expect(encryptField("neu", "a")).toMatch(/^v2:/);
    process.env.DATA_KEY = k1;
    delete process.env.DATA_KEY_VERSION;
    delete process.env.DATA_KEY_V1;
  });

  test("Dateien (Bytes)", () => {
    const data = new Uint8Array([1, 2, 3, 250, 0, 9]);
    const c = encryptBytes(data, "files:1:data");
    expect(Buffer.from(c).includes(Buffer.from(data))).toBe(false);
    expect([...decryptBytes(c, "files:1:data")]).toEqual([...data]);
    expect(() => decryptBytes(c, "files:2:data")).toThrow(DataKeyError);
  });

  test("Blind-Index: gleiche Adresse gleicher Wert, Groß/Klein egal, ohne Klartext", () => {
    expect(blindIndex("Tim@Example.com")).toBe(blindIndex(" tim@example.com "));
    expect(blindIndex("a@b.de")).not.toBe(blindIndex("c@b.de"));
    expect(blindIndex("tim@example.com")).not.toContain("tim");
  });
});
