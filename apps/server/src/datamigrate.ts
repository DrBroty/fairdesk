// Bestandsdaten verschlüsseln: alle Zeilen mit enc_v = 0 (Klartext aus der Zeit vor der Verschlüsselung
// oder von einer alten Version, die kurz parallel lief). Läuft beim Start und danach stündlich.
// Jede Zeile in einer eigenen Transaktion, sicher mehrfach ausführbar (enc_v = 0 ist die Bedingung).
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
    // Dateien einzeln (bis 5 MB je Datei)
    const [f] = (await sql`SELECT id, name, data FROM support.files WHERE enc_v = 0 LIMIT 1`) as { id: string; name: string; data: Uint8Array }[];
    if (!f) break;
    await sql`
      UPDATE support.files SET name = ${encryptField(f.name, `files:${f.id}:name`)}, data = ${encryptBytes(f.data, `files:${f.id}:data`)}, enc_v = ${v}
      WHERE id = ${f.id} AND enc_v = 0`;
    files++;
  }
  return { tickets, messages, files };
}
