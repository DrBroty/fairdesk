// Erinnerung: Anfragen, die seit SUPPORT_REMIND_HOURS (Standard 48) offen sind und auf den Support warten,
// kommen als eine Sammel-Mail ins Mail-Adressen der Admins. Danach frühestens wieder nach derselben Zeit. 0 = aus.
import { config } from "./config";
import { sql } from "./db";
import { decryptField } from "./datacrypt";
import { notifyAdminsText, tag } from "./tickets";

export async function dueTickets(hours: number) {
  const rows = (await sql`
    SELECT id, number::int AS number, subject, updated_at, enc_v FROM support.tickets
    WHERE status = 'open'
      AND updated_at < now() - make_interval(hours => ${hours})
      AND (reminded_at IS NULL OR reminded_at < greatest(updated_at, now() - make_interval(hours => ${hours})))
    ORDER BY updated_at LIMIT 50`) as { id: string; number: number; subject: string; updated_at: Date; enc_v: number }[];
  return rows.map(({ enc_v, ...t }) => ({ ...t, subject: enc_v > 0 ? decryptField(t.subject, `tickets:${t.id}:subject`) : t.subject }));
}

const days = (d: Date) => Math.max(1, Math.floor((Date.now() - new Date(d).getTime()) / 86_400_000));

/** einmal prüfen und ggf. erinnern. Gibt die Zahl der erinnerten Anfragen zurück. Wirft nie. */
export async function remindOnce(hours = config.remindHours): Promise<number> {
  if (!(hours > 0)) return 0;
  try {
    const due = await dueTickets(hours);
    if (!due.length) return 0;
    const title = due.length === 1 ? `Erinnerung: Anfrage ${tag(due[0]!.number)} wartet auf Antwort` : `Erinnerung: ${due.length} Anfragen warten auf Antwort`;
    const lines = due.map((t) => `${tag(t.number)} ${t.subject} (seit ${days(t.updated_at)} ${days(t.updated_at) === 1 ? "Tag" : "Tagen"})`);
    const ok = await notifyAdminsText(title, [...lines, "", "Zum Postfach:"].join("\n"), `${config.publicUrl}/admin`);
    if (!ok) return 0;
    await sql`UPDATE support.tickets SET reminded_at = now() WHERE id IN ${sql(due.map((t) => t.id))}`;
    return due.length;
  } catch (e) {
    console.error("support: Erinnerung ging nicht", e);
    return 0;
  }
}

export function startReminders() {
  if (!(config.remindHours > 0)) return;
  // kurz nach dem Start, dann alle 30 Minuten
  setTimeout(() => void remindOnce(), 60_000);
  setInterval(() => void remindOnce(), 30 * 60 * 1000);
}
