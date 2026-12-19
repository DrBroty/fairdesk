// Mailversand über EMAIL_SMTP_URL (beliebiger SMTP-Anbieter). Ohne URL nur ins Log.
import { createTransport, type Transporter } from "nodemailer";
import { config } from "./config";

export type Mail = { to: string; subject: string; text: string; html?: string };
type Sender = (m: Mail) => Promise<void>;

let override: Sender | null = null;
/** Nur für Tests */
export function setMailSender(s: Sender | null) {
  override = s;
}

let transport: Transporter | null = null;

/** true = rausgeschickt. Wirft nie. */
export async function sendMail(m: Mail): Promise<boolean> {
  try {
    if (override) {
      await override(m);
      return true;
    }
    // nur Entwicklung und Tests: Mails an eine Adresse POSTen statt senden
    if (!config.prod && process.env.MAIL_OUTBOX_URL) {
      await fetch(process.env.MAIL_OUTBOX_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(m) });
      return true;
    }
    if (!config.smtpUrl) {
      console.log(`[Mail nicht konfiguriert] An: ${m.to}\nBetreff: ${m.subject}\n${m.text}`);
      return false;
    }
    transport ??= createTransport(config.smtpUrl);
    await transport.sendMail({ from: config.mailFrom, replyTo: config.supportEmail, to: m.to, subject: m.subject, text: m.text, html: m.html });
    return true;
  } catch (e) {
    console.error("support: Mail ging nicht raus", e instanceof Error ? e.message : e);
    return false;
  }
}
