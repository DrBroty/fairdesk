import { describe, expect, test } from "bun:test";
import { addWork, clock, isTimeZone, workBetween, type WorkHours } from "./worktime";

const H = 3_600_000;
const berlin: WorkHours = { days: [1, 2, 3, 4, 5], from: "09:00", to: "17:00", tz: "Europe/Berlin" };
const at = (s: string) => new Date(s).getTime();
const iso = (n: number) => new Date(n).toISOString();

describe("Arbeitszeit", () => {
  test("ohne Arbeitszeiten zählt jede Stunde", () => {
    expect(workBetween(0, 5 * H, null)).toBe(5 * H);
    expect(addWork(0, 5 * H, null)).toBe(5 * H);
    expect(workBetween(5 * H, 0, null)).toBe(0);
  });

  test("Freitag Nachmittag + 4 Stunden = Montag Vormittag", () => {
    // Fri 18 Dec 2026 15:00 Berlin (UTC+1)
    const due = addWork(at("2026-12-18T14:00:00Z"), 4 * H, berlin);
    expect(iso(due)).toBe("2026-12-21T10:00:00.000Z"); // Mon 11:00
    expect(workBetween(at("2026-12-18T14:00:00Z"), due, berlin)).toBe(4 * H);
  });

  test("Eingang nachts und am Wochenende zählt ab dem nächsten Arbeitsbeginn", () => {
    expect(iso(addWork(at("2026-12-19T12:00:00Z"), H, berlin))).toBe("2026-12-21T09:00:00.000Z");
    expect(iso(addWork(at("2026-12-21T02:00:00Z"), H, berlin))).toBe("2026-12-21T09:00:00.000Z");
    expect(workBetween(at("2026-12-19T00:00:00Z"), at("2026-12-20T20:00:00Z"), berlin)).toBe(0);
  });

  test("Sommerzeit: 9 Uhr bleibt 9 Uhr Ortszeit", () => {
    // clocks change in the night to Sun 28 Mar 2027
    expect(iso(addWork(at("2027-03-26T16:00:00Z"), H, berlin))).toBe("2027-03-29T08:00:00.000Z"); // Mon 10:00 = 08:00 UTC
    expect(workBetween(at("2027-03-26T00:00:00Z"), at("2027-03-30T00:00:00Z"), berlin)).toBe(16 * H);
  });

  test("Zeitzonen weit weg von UTC", () => {
    const auckland = { ...berlin, tz: "Pacific/Auckland" }; // UTC+13 in December
    // Mon 9:00 there = Sun 20:00 UTC
    expect(iso(addWork(at("2026-12-20T10:00:00Z"), H, auckland))).toBe("2026-12-20T21:00:00.000Z");
    const la = { ...berlin, tz: "America/Los_Angeles" }; // UTC-8
    expect(iso(addWork(at("2026-12-21T00:00:00Z"), H, la))).toBe("2026-12-21T18:00:00.000Z");
    expect(isTimeZone("Europe/Berlin")).toBe(true);
    expect(isTimeZone("Mond/Krater")).toBe(false);
  });

  test("Uhr steht in Pausen, und eine gerissene Frist bleibt gerissen", () => {
    // 4 h deadline: ran 1 h, paused 10 h, ran 1 h → 2 h left
    expect(clock(4 * H, [[0, H], [11 * H, 12 * H]], true, null)).toEqual({ dueAt: 14 * H, over: false, left: 2 * H });
    // stopped right now: no due date
    expect(clock(4 * H, [[0, H]], false, null)).toEqual({ dueAt: null, over: false, left: 3 * H });
    // 5 h in a row: missed after 4 h, the pause afterwards changes nothing
    expect(clock(4 * H, [[0, 5 * H], [20 * H, 21 * H]], true, null)).toEqual({ dueAt: 4 * H, over: true, left: 0 });
  });
});
