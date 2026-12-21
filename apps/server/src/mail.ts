// Outgoing mail via EMAIL_SMTP_URL (any SMTP provider). Without a URL it only goes to the log.
import { createTransport, type Transporter } from "nodemailer";
import { config } from "./config";

export type Mail = { to: string; subject: string; text: string; html?: string };
type Sender = (m: Mail) => Promise<void>;

let override: Sender | null = null;
/** for tests only */
export function setMailSender(s: Sender | null) {
  override = s;
}

let transport: Transporter | null = null;

/** true = sent. Never throws. */
export async function sendMail(m: Mail): Promise<boolean> {
  try {
    if (override) {
      await override(m);
      return true;
    }
    // development and tests only: POST mails to an address instead of sending them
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
