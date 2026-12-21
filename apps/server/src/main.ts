import { handleApi } from "./api";
import { loadArticles } from "./articles";
import { checkConfig, config } from "./config";
import { assertDataKeys } from "./datacrypt";
import { encryptExisting } from "./datamigrate";
import { migrate, sql } from "./db";
import { startDiscord } from "./discord/bot";
import { startReminders } from "./reminders";
import { err } from "./http-util";
import { startSla } from "./sla";
import { serveStatic } from "./static";

checkConfig();
assertDataKeys();
await migrate();
{
  const n = await encryptExisting();
  if (n.tickets + n.messages + n.files) console.info(`support: verschlüsselt: ${n.tickets} Anfragen, ${n.messages} Nachrichten, ${n.files} Dateien`);
  // alte Version läuft beim Umschalten kurz parallel und schreibt noch Klartext: stündlich nachziehen
  setInterval(() => void encryptExisting().catch((e) => console.error("support: Verschlüsseln ging nicht", e)), 3_600_000).unref();
}
const articles = await loadArticles();
console.info(`support: ${articles.size} Hilfe-Artikel geladen`);

const server = Bun.serve({
  port: config.port,
  // Mails an support@ kommen mit Anhängen als JSON (der Worker schickt die ganze Mail)
  maxRequestBodySize: 45 * 1024 * 1024,
  async fetch(req, srv) {
    const url = new URL(req.url);
    try {
      if (url.pathname.startsWith("/api/")) return await handleApi(req, url, srv.requestIP(req)?.address ?? null);
      // alte Hilfe-Adressen der Mail-App (/docs/…) → Artikel
      const old = url.pathname.match(/^\/docs(?:\/([a-z0-9-]+))?\/?$/);
      if (old) return Response.redirect(`${config.publicUrl}${old[1] ? `/artikel/${old[1]}` : "/"}`, 301);
      return await serveStatic(url);
    } catch (error) {
      console.error("support: Fehler", req.method, url.pathname, error);
      return err("Serverfehler.", 500);
    }
  },
});

console.info(`support: läuft auf ${server.url}`);
startReminders();
startSla();
startDiscord();

async function shutdown() {
  await sql.close();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
