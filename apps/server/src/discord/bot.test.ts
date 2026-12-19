import { beforeAll, describe, expect, test } from "bun:test";
import { formValues, split } from "./bot";

describe("Discord-Hilfen", () => {
  test("Formular-Werte aus Labels und Action Rows", () => {
    const v = formValues([
      { type: 18, id: 1, component: { type: 3, custom_id: "category", values: ["fehler"] } },
      { type: 18, id: 2, component: { type: 4, custom_id: "subject", value: "Login geht nicht" } },
      { type: 1, components: [{ type: 4, custom_id: "text", value: "Seit heute" }] },
    ]);
    expect(v).toEqual({ category: "fehler", subject: "Login geht nicht", text: "Seit heute" });
    expect(formValues(undefined)).toEqual({});
  });

  test("lange Antworten werden an Zeilenenden geteilt", () => {
    const text = `${"a".repeat(3000)}\n${"b".repeat(3000)}`;
    expect(split(text)).toEqual(["a".repeat(3000), "b".repeat(3000)]);
    expect(split("kurz")).toEqual(["kurz"]);
    expect(split("x".repeat(9000)).map((s) => s.length)).toEqual([4000, 4000, 1000]);
  });
});

// Ablauf mit echter Datenbank und falschem Discord (nimmt REST-Aufrufe entgegen)
describe("Discord-Tickets", () => {
  type Call = { method: string; path: string; body: any };
  const calls: Call[] = [];
  let threadNo = 0;
  const rest = async (method: string, path: string, body?: unknown) => {
    calls.push({ method, path, body });
    if (method === "POST" && path.endsWith("/threads")) return { id: `90000000000000${++threadNo}` };
    if (method === "POST" && path.endsWith("/messages")) return { id: "80000000000000001" };
    if (method === "GET") throw new Error("Discord 404: Unknown Message");
    return null;
  };
  const CHANNEL = "70000000000000001";
  const ROLE = "60000000000000001";
  const USER = { id: "50000000000000001", username: "lena", global_name: "Lena" };
  let bot: InstanceType<typeof import("./bot").DiscordBot>;
  let mod: typeof import("./bot");
  let tickets: typeof import("../tickets");
  let db: typeof import("../db");

  beforeAll(async () => {
    process.env.DATA_KEY = Buffer.alloc(32, 7).toString("base64");
    process.env.DATA_INDEX_KEY = Buffer.alloc(32, 8).toString("base64");
    delete process.env.DATA_KEY_VERSION;
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || "postgres://support:support@localhost:5432/supporttest";
    db = await import("../db");
    await db.migrate();
    await db.sql`DELETE FROM support.discord_state`;
    await db.sql`DELETE FROM support.tickets WHERE source = 'discord'`;
    mod = await import("./bot");
    tickets = await import("../tickets");
    bot = new mod.DiscordBot(rest, { channel: CHANNEL, teamRole: ROLE, lang: "en" });
  });

  const last = (pred: (c: Call) => boolean) => [...calls].reverse().find(pred);

  test("READY postet den Knopf einmal", async () => {
    await bot.event({ t: "READY", d: { application: { id: "40000000000000001" } } });
    const panel = last((c) => c.method === "POST" && c.path === `/channels/${CHANNEL}/messages`);
    expect(panel?.body.components[0].components[0].custom_id).toBe("fairdesk:open");
    // gemerkt: beim nächsten READY wird nur geprüft (GET schlägt hier fehl → neu posten)
    const [row] = await db.sql`SELECT value FROM support.discord_state WHERE key = ${`panel:${CHANNEL}`}`;
    expect(row).toBeTruthy();
  });

  let thread = "";
  test("Knopf → Formular → privater Thread und Anfrage", async () => {
    await bot.event({ t: "INTERACTION_CREATE", d: { id: "1", token: "tok1", type: 3, data: { custom_id: "fairdesk:open" }, member: { user: USER, roles: [] } } });
    const modal = last((c) => c.path === "/interactions/1/tok1/callback");
    expect(modal?.body.type).toBe(9);
    expect(modal?.body.data.components.map((c: any) => c.component.custom_id)).toEqual(["category", "subject", "text"]);

    await bot.event({
      t: "INTERACTION_CREATE",
      d: {
        id: "2", token: "tok2", type: 5, member: { user: USER, roles: [] },
        data: {
          custom_id: "fairdesk:form",
          components: [
            { type: 18, component: { type: 3, custom_id: "category", values: ["fehler"] } },
            { type: 18, component: { type: 4, custom_id: "subject", value: "Login geht nicht" } },
            { type: 18, component: { type: 4, custom_id: "text", value: "Seit heute kein Login." } },
          ],
        },
      },
    });
    const create = last((c) => c.path === `/channels/${CHANNEL}/threads`);
    expect(create?.body).toMatchObject({ type: 12, invitable: false });
    thread = `90000000000000${threadNo}`;
    expect(last((c) => c.method === "PUT")?.path).toBe(`/channels/${thread}/thread-members/${USER.id}`);
    const intro = last((c) => c.path === `/channels/${thread}/messages`);
    expect(intro?.body.content).toBe(`<@${USER.id}> <@&${ROLE}>`);
    expect(last((c) => c.method === "PATCH" && c.path.includes("@original"))?.body.content).toContain(`<#${thread}>`);

    const [r] = await db.sql`SELECT id FROM support.tickets WHERE discord_thread = ${thread}`;
    const t = (await tickets.getTicket((r as { id: string }).id))!;
    expect(t).toMatchObject({ source: "discord", category: "fehler", name: "Lena", subject: "Discord: Login geht nicht", status: "open" });
  });

  test("zweites Ticket gleichzeitig geht nicht", async () => {
    await bot.event({ t: "INTERACTION_CREATE", d: { id: "3", token: "tok3", type: 3, data: { custom_id: "fairdesk:open" }, member: { user: USER, roles: [] } } });
    const r = last((c) => c.path === "/interactions/3/tok3/callback");
    expect(r?.body).toMatchObject({ type: 4, data: { flags: 64 } });
    expect(r?.body.data.content).toContain(`<#${thread}>`);
  });

  test("Nachrichten im Thread: Kunde, Team, Bots nicht", async () => {
    await bot.event({ t: "MESSAGE_CREATE", d: { channel_id: thread, content: "Noch da?", author: USER, member: { roles: [] } } });
    await bot.event({ t: "MESSAGE_CREATE", d: { channel_id: thread, content: "Schauen wir an.", author: { id: "50000000000000002", username: "tim" }, member: { roles: [ROLE] } } });
    await bot.event({ t: "MESSAGE_CREATE", d: { channel_id: thread, content: "ich bin ein Bot", author: { id: "1", bot: true } } });
    await bot.event({ t: "MESSAGE_CREATE", d: { channel_id: "123456789", content: "anderer Kanal", author: USER } });
    const [r] = await db.sql`SELECT id FROM support.tickets WHERE discord_thread = ${thread}`;
    const id = (r as { id: string }).id;
    const msgs = (await tickets.messagesOf(id, true)).map((m) => `${m.author}/${m.via}: ${m.body}`);
    expect(msgs).toEqual(["customer/discord: Seit heute kein Login.", "customer/discord: Noch da?", "support/discord: Schauen wir an."]);
    expect((await tickets.getTicket(id))!.status).toBe("answered");
  });

  test("Antwort und Schließen aus dem Postfach gehen in den Thread", async () => {
    const [r] = await db.sql`SELECT id FROM support.tickets WHERE discord_thread = ${thread}`;
    const t = (await tickets.getTicket((r as { id: string }).id))!;
    expect(await mod.toDiscord(t, { text: "Ist behoben.", close: true }, bot)).toBe(true);
    const posts = calls.filter((c) => c.path === `/channels/${thread}/messages`).slice(-2);
    expect(posts[0]!.body.embeds[0].description).toBe("Ist behoben.");
    expect(posts[1]!.body.content).toContain("closed");
    expect(last((c) => c.method === "PATCH" && c.path === `/channels/${thread}`)?.body).toEqual({ archived: true, locked: true });
    // Anfragen aus dem Web gehen nie nach Discord
    expect(await mod.toDiscord({ ...t, source: "web" }, { text: "x" }, bot)).toBe(false);
  });

  test("Team entsperrt/sperrt den Thread in Discord", async () => {
    const [r] = await db.sql`SELECT id FROM support.tickets WHERE discord_thread = ${thread}`;
    const id = (r as { id: string }).id;
    await tickets.setStatus(id, "closed");
    await bot.event({ t: "THREAD_UPDATE", d: { id: thread, thread_metadata: { archived: false, locked: false } } });
    expect((await tickets.getTicket(id))!.status).toBe("open");
    // nur archiviert (Inaktivität) = bleibt offen
    await bot.event({ t: "THREAD_UPDATE", d: { id: thread, thread_metadata: { archived: true, locked: false } } });
    expect((await tickets.getTicket(id))!.status).toBe("open");
    await bot.event({ t: "THREAD_UPDATE", d: { id: thread, thread_metadata: { archived: true, locked: true } } });
    expect((await tickets.getTicket(id))!.status).toBe("closed");
    const sys = (await tickets.messagesOf(id, true)).filter((m) => m.author === "system").map((m) => m.body);
    expect(sys).toEqual(["Ticket in Discord wieder geöffnet.", "Ticket in Discord geschlossen."]);
  });

  test("Schließen-Knopf im Thread", async () => {
    const [r] = await db.sql`SELECT id FROM support.tickets WHERE discord_thread = ${thread}`;
    const id = (r as { id: string }).id;
    await tickets.setStatus(id, "open");
    await bot.event({ t: "INTERACTION_CREATE", d: { id: "4", token: "tok4", type: 3, channel_id: thread, data: { custom_id: "fairdesk:close" }, member: { user: USER, roles: [] } } });
    expect(last((c) => c.path === "/interactions/4/tok4/callback")?.body.type).toBe(4);
    expect((await tickets.getTicket(id))!.status).toBe("closed");
    expect(last((c) => c.method === "PATCH" && c.path === `/channels/${thread}`)?.body).toEqual({ archived: true, locked: true });
  });
});
