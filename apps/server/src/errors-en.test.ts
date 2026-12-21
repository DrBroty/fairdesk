import { expect, test } from "bun:test";
import { Glob } from "bun";
import { errorEn } from "./errors-en";

// Jede Fehlermeldung, die die API schicken kann, braucht eine englische Fassung (errors-en.ts)
test("alle Fehlermeldungen haben Englisch", async () => {
  const missing: string[] = [];
  for await (const file of new Glob("**/*.ts").scan(import.meta.dir)) {
    if (file.endsWith(".test.ts") || file === "errors-en.ts") continue;
    const src = await Bun.file(`${import.meta.dir}/${file}`).text();
    const found = [
      ...src.matchAll(/err\("([^"]+)"/g),
      ...src.matchAll(/error: "([^"]+\.)"/g),
      ...src.matchAll(/return "([A-ZÄÖÜ„][^"]+\.)"/g),
    ].map((m) => m[1]!);
    for (const de of found) if (!errorEn(de)) missing.push(`${file}: ${de}`);
  }
  expect(missing).toEqual([]);
});

test("Meldungen mit Zahl", () => {
  expect(errorEn("Höchstens 3 Anhänge.")).toBe("At most 3 attachments.");
  expect(errorEn("Bitte höchstens 3 Links.")).toBe("Please use at most 3 links.");
  expect(errorEn("Unbekannt.")).toBeUndefined();
});
