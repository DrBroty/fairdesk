// Tickets from Discord (optional, only with DISCORD_BOT_TOKEN): built-in bot, no separate service needed.
// Flow: "Open ticket" button in the channel DISCORD_TICKET_CHANNEL → form → private thread (only the person + team).
// Messages in the thread land in the request (source = discord), answers from the inbox go to the thread.
// Closing/reopening works in both directions. Everything runs over the gateway (no public interactions URL needed).
import { activeCategories, MAX_ACTIVE, pickCategory } from "../categories";
import { config } from "../config";
import { sql } from "../db";
import {
  addMessage, cleanBody, createTicket, getTicket, MAX_NAME, MAX_SUBJECT, notifyAdmins, oneLine, type Ticket,
} from "../tickets";
import { Gateway, INTENTS, type Ereignis } from "./gateway";
import { theme } from "../themes";
import { makeRest, type Rest } from "./rest";

const OPEN = "fairdesk:open";
const FORM = "fairdesk:form";
const CLOSE = "fairdesk:close";
/** messages per ticket and day from Discord (flood protection) */
export const MAX_PER_DAY = 200;
const SNOWFLAKE = /^\d{5,25}$/;
/** the support color of the theme, for messages posted from now on */
const color = () => Number.parseInt(theme().support.slice(1), 16);
/** embed description: at most 4096 characters */
const MAX_PART = 4000;

type Lang = "de" | "en";
const TEXT = {
  de: {
    panelTitle: "Support",
    panel: "Brauchst du Hilfe? Klick auf **Ticket öffnen**. Es öffnet sich ein privater Thread, den nur du und das Team sehen.",
    open: "Ticket öffnen",
    formTitle: "Ticket öffnen",
    topic: "Worum geht es?",
    subject: "Betreff",
    text: "Was ist passiert?",
    already: (t: string) => `Du hast schon ein offenes Ticket: <#${t}>`,
    created: (n: number, t: string) => `✅ Ticket #${n} ist offen: <#${t}>`,
    failed: "Das Ticket ließ sich gerade nicht öffnen. Bitte sag dem Team Bescheid.",
    intro: "Danke! Das Team meldet sich hier. Du kannst jederzeit weiterschreiben.",
    close: "Schließen",
    closed: "🔒 Ticket geschlossen.",
    closedInbox: "🔒 Ticket im Support-Postfach geschlossen.",
    reopenedInbox: "🔓 Ticket im Support-Postfach wieder geöffnet.",
    support: "Support",
    request: "Anfrage",
  },
  en: {
    panelTitle: "Support",
    panel: "Need help? Click **Open ticket**. A private thread opens that only you and the team can see.",
    open: "Open ticket",
    formTitle: "Open ticket",
    topic: "What is it about?",
    subject: "Subject",
    text: "What happened?",
    already: (t: string) => `You already have an open ticket: <#${t}>`,
    created: (n: number, t: string) => `✅ Ticket #${n} is open: <#${t}>`,
    failed: "The ticket could not be opened right now. Please tell the team.",
    intro: "Thanks! The team will answer here. You can keep writing at any time.",
    close: "Close",
    closed: "🔒 Ticket closed.",
    closedInbox: "🔒 Ticket closed in the support inbox.",
    reopenedInbox: "🔓 Ticket reopened in the support inbox.",
    support: "Support",
    request: "Request",
  },
} as const;

type User = { id: string; bot?: boolean; username?: string; global_name?: string | null };
type Interaction = {
  id: string;
  token: string;
  type: number;
  channel_id?: string;
  data?: { custom_id?: string; components?: unknown[] };
  member?: { user?: User; nick?: string | null; roles?: string[] };
  user?: User;
};
type MessageEvent = {
  channel_id?: string;
  content?: string;
  webhook_id?: string;
  author?: User;
  member?: { nick?: string | null; roles?: string[] };
  attachments?: { filename?: string }[];
};

/** split text into chunks for Discord, at line ends if possible */
export function split(text: string, max = MAX_PART): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    let cut = rest.lastIndexOf("\n", max);
    if (cut < max / 2) cut = max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** values from a submitted form (label → component), however deeply nested */
export function formValues(components: unknown[] | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (c: unknown) => {
    if (!c || typeof c !== "object") return;
    const o = c as { custom_id?: unknown; value?: unknown; values?: unknown; component?: unknown; components?: unknown };
    if (typeof o.custom_id === "string") {
      if (typeof o.value === "string") out[o.custom_id] = o.value;
      else if (Array.isArray(o.values) && typeof o.values[0] === "string") out[o.custom_id] = o.values[0];
    }
    if (o.component) walk(o.component);
    if (Array.isArray(o.components)) o.components.forEach(walk);
  };
  (components ?? []).forEach(walk);
  return out;
}

const displayName = (u: User | undefined, nick?: string | null) => oneLine(nick || u?.global_name || u?.username || "Discord", MAX_NAME);

export class DiscordBot {
  appId = "";
  private threads = new Map<string, string>(); // thread → request ID
  readonly t: (typeof TEXT)[Lang];

  constructor(
    private rest: Rest,
    private o: { channel: string; teamRole: string; lang: Lang },
  ) {
    this.t = TEXT[o.lang];
  }

  async event(e: Ereignis) {
    if (e.t === "READY") {
      this.appId = (e.d as { application?: { id?: string } }).application?.id ?? "";
      await this.ensurePanel();
    } else if (e.t === "INTERACTION_CREATE") await this.interaction(e.d as Interaction);
    else if (e.t === "MESSAGE_CREATE") await this.message(e.d as MessageEvent);
    else if (e.t === "THREAD_UPDATE") await this.threadUpdate(e.d as { id?: string; thread_metadata?: { archived?: boolean; locked?: boolean } });
  }

  // ---------- button in the ticket channel ----------

  /** Message with "Open ticket" in the channel, once. Remembered in support.discord_state. */
  async ensurePanel() {
    if (!SNOWFLAKE.test(this.o.channel)) return;
    const key = `panel:${this.o.channel}`;
    const [row] = await sql`SELECT value FROM support.discord_state WHERE key = ${key}`;
    const id = (row as { value?: string } | undefined)?.value;
    if (id) {
      try {
        await this.rest("GET", `/channels/${this.o.channel}/messages/${id}`);
        return;
      } catch {
        /* deleted: post again */
      }
    }
    const msg = (await this.rest("POST", `/channels/${this.o.channel}/messages`, {
      embeds: [{ title: `${config.productName} ${this.t.panelTitle}`, description: this.t.panel, color: color() }],
      components: [{ type: 1, components: [{ type: 2, style: 1, label: this.t.open, emoji: { name: "🎫" }, custom_id: OPEN }] }],
    })) as { id: string };
    await sql`INSERT INTO support.discord_state (key, value) VALUES (${key}, ${msg.id})
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
  }

  // ---------- buttons and form ----------

  private reply(i: Interaction, type: number, data?: unknown) {
    return this.rest("POST", `/interactions/${i.id}/${i.token}/callback`, data === undefined ? { type } : { type, data });
  }

  private editReply(i: Interaction, content: string) {
    return this.rest("PATCH", `/webhooks/${this.appId}/${i.token}/messages/@original`, { content, allowed_mentions: { parse: [] } });
  }

  async interaction(i: Interaction) {
    const id = i.data?.custom_id;
    const user = i.member?.user ?? i.user;
    if (!user || !id) return;
    if (i.type === 3 && id === OPEN) {
      const open = await this.openThreadOf(user.id);
      if (open) return this.reply(i, 4, { content: this.t.already(open), flags: 64, allowed_mentions: { parse: [] } });
      const lang = this.o.lang === "de" ? "de" : "en";
      const options = (await activeCategories()).slice(0, MAX_ACTIVE).map((c) => ({ label: c[lang].slice(0, 100), value: c.id }));
      return this.reply(i, 9, {
        custom_id: FORM,
        title: this.t.formTitle,
        components: [
          { type: 18, label: this.t.topic, component: { type: 3, custom_id: "category", options } },
          { type: 18, label: this.t.subject, component: { type: 4, custom_id: "subject", style: 1, min_length: 3, max_length: 100, required: true } },
          { type: 18, label: this.t.text, component: { type: 4, custom_id: "text", style: 2, min_length: 5, max_length: 4000, required: true } },
        ],
      });
    }
    if (i.type === 5 && id === FORM) return this.createFromForm(i, user);
    if (i.type === 3 && id === CLOSE && i.channel_id) {
      const t = await this.ticketOf(i.channel_id);
      if (!t) return this.reply(i, 6);
      await this.reply(i, 4, { content: this.t.closed, allowed_mentions: { parse: [] } });
      if (t.status !== "closed")
        await addMessage(t, { author: "system", userId: null, authorName: "", body: "Ticket in Discord geschlossen.", via: "discord", status: "closed" });
      await this.rest("PATCH", `/channels/${i.channel_id}`, { archived: true, locked: true });
    }
  }

  private async createFromForm(i: Interaction, user: User) {
    await this.reply(i, 5, { flags: 64 });
    const v = formValues(i.data?.components);
    const subject = oneLine(v.subject ?? "", MAX_SUBJECT - 10) || "Ticket";
    const text = cleanBody(v.text ?? "");
    const category = await pickCategory(v.category);
    const name = displayName(user, i.member?.nick);
    try {
      const existing = await this.openThreadOf(user.id);
      if (existing) return void (await this.editReply(i, this.t.already(existing)));
      const thread = (await this.rest("POST", `/channels/${this.o.channel}/threads`, {
        name: `${name} · ${subject}`.slice(0, 100),
        type: 12, // private thread
        invitable: false,
        auto_archive_duration: 10080,
      })) as { id: string };
      const { ticket } = await createTicket({
        userId: null,
        email: "",
        name,
        subject: `Discord: ${subject}`.slice(0, MAX_SUBJECT),
        category,
        body: text || "(ohne Text)",
        source: "discord",
        meta: { discordUserId: user.id, lang: this.o.lang },
      });
      await sql`UPDATE support.tickets SET discord_thread = ${thread.id} WHERE id = ${ticket.id}`;
      this.threads.set(thread.id, ticket.id);
      await this.rest("PUT", `/channels/${thread.id}/thread-members/${user.id}`);
      const role = SNOWFLAKE.test(this.o.teamRole) ? this.o.teamRole : "";
      await this.rest("POST", `/channels/${thread.id}/messages`, {
        content: `<@${user.id}>${role ? ` <@&${role}>` : ""}`,
        allowed_mentions: { users: [user.id], roles: role ? [role] : [] },
        embeds: [{ title: `#${ticket.number} · ${subject}`, description: [text, "", this.t.intro].join("\n").slice(0, MAX_PART), color: color() }],
        components: [{ type: 1, components: [{ type: 2, style: 2, label: this.t.close, emoji: { name: "🔒" }, custom_id: CLOSE }] }],
      });
      await this.editReply(i, this.t.created(ticket.number, thread.id));
      void notifyAdmins(ticket, text, true);
    } catch (e) {
      console.error("support: Discord-Ticket ging nicht", e instanceof Error ? e.message : e);
      await this.editReply(i, this.t.failed).catch(() => {});
    }
  }

  // ---------- messages and thread changes ----------

  async message(d: MessageEvent) {
    if (!d.channel_id || !d.author || d.author.bot || d.webhook_id) return;
    const t = await this.ticketOf(d.channel_id);
    if (!t) return;
    const files = (d.attachments ?? []).map((a) => `📎 ${a.filename ?? "Datei"} (Anhang in Discord)`);
    const text = cleanBody([d.content?.trim() ?? "", ...files].filter(Boolean).join("\n"));
    if (!text) return;
    const [c] = await sql`
      SELECT count(*)::int AS n FROM support.messages
      WHERE ticket_id = ${t.id} AND via = 'discord' AND created_at > now() - interval '1 day'`;
    if ((c as { n: number }).n >= MAX_PER_DAY) return;
    const team = !!this.o.teamRole && (d.member?.roles ?? []).includes(this.o.teamRole);
    await addMessage(t, { author: team ? "support" : "customer", userId: null, authorName: displayName(d.author, d.member?.nick), body: text, via: "discord" });
    // notify the team only if the request was not already open
    if (!team && t.status !== "open") void notifyAdmins(t, text, false);
  }

  /** The team locks/unlocks the thread by hand. Only archived (after inactivity) does not count as closed. */
  async threadUpdate(d: { id?: string; thread_metadata?: { archived?: boolean; locked?: boolean } }) {
    const m = d.thread_metadata;
    if (!d.id || !m) return;
    const t = await this.ticketOf(d.id);
    if (!t) return;
    if (m.locked && m.archived && t.status !== "closed")
      await addMessage(t, { author: "system", userId: null, authorName: "", body: "Ticket in Discord geschlossen.", via: "discord", status: "closed" });
    else if (!m.locked && t.status === "closed") {
      await addMessage(t, { author: "system", userId: null, authorName: "", body: "Ticket in Discord wieder geöffnet.", via: "discord", status: "open" });
      void notifyAdmins(t, "Ticket in Discord wieder geöffnet.", false);
    }
  }

  // ---------- from the inbox ----------

  /** Answer, close or reopen in the thread. The status in the database is already set. */
  async fromInbox(ticket: Ticket, p: { text?: string; close?: boolean; reopen?: boolean; wasClosed?: boolean; agent?: string }) {
    const thread = await this.threadOf(ticket.id);
    if (!thread) return false;
    const path = `/channels/${thread}`;
    if ((p.text || p.reopen) && (p.wasClosed || p.reopen)) await this.rest("PATCH", path, { archived: false, locked: false });
    if (p.reopen && !p.text) await this.rest("POST", `${path}/messages`, { content: this.t.reopenedInbox, allowed_mentions: { parse: [] } });
    if (p.text) {
      const parts = split(p.text);
      for (const [n, part] of parts.entries())
        await this.rest("POST", `${path}/messages`, {
          allowed_mentions: { parse: [] },
          embeds: [
            {
              ...(n === 0 ? { author: { name: `${p.agent ? `${p.agent} · ` : ""}${config.productName} ${this.t.support}` } } : {}),
              description: part,
              color: color(),
              ...(n === parts.length - 1 ? { footer: { text: `${this.t.request} #${ticket.number}` }, timestamp: new Date().toISOString() } : {}),
            },
          ],
        });
    }
    if (p.close) {
      await this.rest("POST", `${path}/messages`, { content: this.t.closedInbox, allowed_mentions: { parse: [] } });
      await this.rest("PATCH", path, { archived: true, locked: true });
    }
    return true;
  }

  // ---------- helpers ----------

  private async ticketOf(thread: string): Promise<Ticket | null> {
    let id = this.threads.get(thread);
    if (!id) {
      const [r] = await sql`SELECT id FROM support.tickets WHERE discord_thread = ${thread}`;
      id = (r as { id?: string } | undefined)?.id;
      if (!id) return null;
      this.threads.set(thread, id);
    }
    return getTicket(id);
  }

  private async threadOf(ticketId: string): Promise<string | null> {
    const [r] = await sql`SELECT discord_thread FROM support.tickets WHERE id = ${ticketId}`;
    return (r as { discord_thread?: string | null } | undefined)?.discord_thread ?? null;
  }

  /** this person's open ticket (one ticket at a time) */
  private async openThreadOf(userId: string): Promise<string | null> {
    const [r] = await sql`
      SELECT discord_thread FROM support.tickets
      WHERE source = 'discord' AND status <> 'closed' AND discord_thread IS NOT NULL AND meta->>'discordUserId' = ${userId}
      ORDER BY created_at DESC LIMIT 1`;
    return (r as { discord_thread?: string } | undefined)?.discord_thread ?? null;
  }
}

// ---------- start (main.ts) and calls from the inbox (api.ts) ----------

let bot: DiscordBot | null = null;
let gateway: Gateway | null = null;

export const discordEnabled = () => !!bot;

export function startDiscord() {
  if (!config.discordToken) return;
  if (!SNOWFLAKE.test(config.discordChannel)) {
    console.error("support: DISCORD_TICKET_CHANNEL fehlt oder ist keine Kanal-ID. Discord bleibt aus.");
    return;
  }
  bot = new DiscordBot(makeRest(config.discordToken), { channel: config.discordChannel, teamRole: config.discordTeamRole, lang: config.discordLang });
  gateway = new Gateway({
    token: config.discordToken,
    intents: INTENTS.GUILDS | INTENTS.GUILD_MESSAGES | INTENTS.MESSAGE_CONTENT,
    beiEreignis: (e) => bot!.event(e),
    log: (s) => console.info(`support: discord ${s}`),
  });
  gateway.start();
}

export const discordConnected = () => !!gateway?.verbunden;

/** Send an answer/status from the inbox to Discord. Never throws. */
export async function toDiscord(ticket: Ticket, p: Parameters<DiscordBot["fromInbox"]>[1], b: DiscordBot | null = bot): Promise<boolean> {
  if (!b || ticket.source !== "discord") return false;
  try {
    return await b.fromInbox(ticket, p);
  } catch (e) {
    console.error("support: Discord-Antwort ging nicht", e instanceof Error ? e.message : e);
    return false;
  }
}
