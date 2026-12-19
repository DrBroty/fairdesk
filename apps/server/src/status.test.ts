import { describe, expect, test } from "bun:test";
import { evaluate, kumaUrls } from "./status";

describe("Störungs-Banner", () => {
  test("Adressen aus der Statusseite", () => {
    expect(kumaUrls("https://status.example.com/status/acme")).toEqual({
      page: "https://status.example.com/api/status-page/acme",
      beats: "https://status.example.com/api/status-page/heartbeat/acme",
    });
    expect(kumaUrls("https://example.org/")).toBeNull();
  });

  test("nur passende Gruppe, letzter Schlag zählt, Vorfall nur mit Gruppennamen", () => {
    const page = {
      incidents: [{ title: "CloudMod langsam", style: "danger" }],
      publicGroupList: [
        { name: "acme.email", monitorList: [{ id: 1, name: "Mail" }, { id: 2, name: "Docs" }] },
        { name: "Cloudmod.io", monitorList: [{ id: 3, name: "API" }] },
      ],
    };
    expect(evaluate(page, { heartbeatList: { "1": [{ status: 0 }, { status: 1 }], "2": [{ status: 1 }], "3": [{ status: 0 }] } }, "acme")).toEqual({
      problem: false, down: [], maintenance: false, incident: null,
    });
    expect(evaluate(page, { heartbeatList: { "2": [{ status: 3 }] } }, "acme").maintenance).toBe(true);
    expect(evaluate({ ...page, incidents: [{ title: "Störung bei acme Mail", style: "danger" }] }, {}, "acme").incident).toBe("Störung bei acme Mail");
  });

  test("Hinweis (info) oder erledigter Vorfall ist keine Störung", () => {
    const page = { publicGroupList: [{ name: "acme – Apps", monitorList: [{ id: 11, name: "Webseite" }] }] };
    const umzug = { title: "acme ist umgezogen", content: "Die Apps laufen jetzt auf acme.example.", style: "info", active: true };
    expect(evaluate({ ...page, incidents: [umzug] }, { heartbeatList: { "11": [{ status: 1 }] } }, "acme").problem).toBe(false);
    expect(evaluate({ ...page, incidents: [{ ...umzug, style: "warning", active: false }] }, {}, "acme").problem).toBe(false);
    expect(evaluate({ ...page, incidents: [{ ...umzug, style: "warning" }] }, {}, "acme").incident).toBe("acme ist umgezogen");
  });

  test("echte Statusseite acme-app: Gruppen „acme – …“ passen", () => {
    const page = { publicGroupList: [{ name: "acme – Mail", monitorList: [{ id: 5, name: "Mail-API" }] }] };
    expect(evaluate(page, { heartbeatList: { "5": [{ status: 0 }] } }, "acme").down).toEqual(["Mail-API"]);
  });
});
