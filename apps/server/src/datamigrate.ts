// Encrypt existing data: all rows with enc_v = 0 (plaintext from before encryption
// or from an old version that briefly ran in parallel). Runs at startup and then hourly.
// Every row in its own transaction, safe to run repeatedly (enc_v = 0 is the condition).
import { blindIndex, currentVersion, encryptBytes, encryptField } from "./datacrypt";
import { sql } from "./db";

export async function encryptExisting(): Promise<{ tickets: number; messages: number; files: number }> {
  const v = currentVersion();
  let tickets = 0;
  let messages = 0;
  let files = 0;

  for (;;) {
    const rows = (await sql`SELECT id, email, name, subject FROM support.tickets WHERE enc_v = 0 LIMIT 200`) as { id: string; email: string; name: string; subject: string }[];
    if (!rows.length) break;
    for (const t of rows) {
      await sql`
        UPDATE support.tickets SET email = ${encryptField(t.email.toLowerCase(), `tickets:${t.id}:email`)}, name = ${encryptField(t.name, `tickets:${t.id}:name`)},
          subject = ${encryptField(t.subject, `tickets:${t.id}:subject`)}, email_idx = ${blindIndex(t.email)}, enc_v = ${v}
        WHERE id = ${t.id} AND enc_v = 0`;
      tickets++;
    }
  }

  for (;;) {
    const rows = (await sql`SELECT id, author_name, body FROM support.messages WHERE enc_v = 0 LIMIT 200`) as { id: string; author_name: string; body: string }[];
    if (!rows.length) break;
    for (const m of rows) {
      await sql`
        UPDATE support.messages SET author_name = ${encryptField(m.author_name, `messages:${m.id}:author_name`)}, body = ${encryptField(m.body, `messages:${m.id}:body`)}, enc_v = ${v}
        WHERE id = ${m.id} AND enc_v = 0`;
      messages++;
    }
  }

  for (;;) {
    // Files one by one (up to 5 MB each)
    const [f] = (await sql`SELECT id, name, data FROM support.files WHERE enc_v = 0 LIMIT 1`) as { id: string; name: string; data: Uint8Array }[];
    if (!f) break;
    await sql`
      UPDATE support.files SET name = ${encryptField(f.name, `files:${f.id}:name`)}, data = ${encryptBytes(f.data, `files:${f.id}:data`)}, enc_v = ${v}
      WHERE id = ${f.id} AND enc_v = 0`;
    files++;
  }
  return { tickets, messages, files };
}
