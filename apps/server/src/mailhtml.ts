// Shared mail layout (support color of the theme, light background).
// Inline styles only, so mail programs display it. Every mail also has a plain-text part.
import { config } from "./config";
import { theme } from "./themes";

export const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function mailHtml(o: { titel: string; absaetze: string[]; knopf?: { text: string; link: string }; hinweis?: string; en?: boolean }): string {
  const p = o.absaetze.map((a) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;color:#1f2937;white-space:pre-wrap">${esc(a)}</p>`).join("");
  const knopf = o.knopf
    ? `<p style="margin:24px 0"><a href="${esc(o.knopf.link)}" style="display:inline-block;background:${theme().support};color:#ffffff;text-decoration:none;font-weight:600;font-size:16px;padding:12px 24px;border-radius:6px">${esc(o.knopf.text)}</a></p>
<p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:#6b7280">${o.en ? "Button not working? Copy this link into your browser:" : "Funktioniert der Knopf nicht? Diesen Link in den Browser kopieren:"}<br><a href="${esc(o.knopf.link)}" style="color:${theme().support};word-break:break-all">${esc(o.knopf.link)}</a></p>`
    : "";
  const hinweis = o.hinweis ? `<p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:#6b7280;white-space:pre-wrap">${esc(o.hinweis)}</p>` : "";
  return `<!doctype html>
<html lang="${o.en ? "en" : "de"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.titel)}</title></head>
<body style="margin:0;padding:24px 12px;background:#f3f4f6;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:8px;overflow:hidden">
<tr><td style="background:${theme().support};padding:16px 28px"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="padding-right:12px"><img src="${esc(config.publicUrl)}/logo-192.png" width="40" height="40" alt="" style="display:block;border-radius:6px"></td><td style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:.2px">${esc(config.productName)}<span style="font-weight:400;opacity:.85"> Support</span></td></tr></table></td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#111827">${esc(o.titel)}</h1>
${p}${knopf}${hinweis}
</td></tr>
<tr><td style="padding:16px 28px;background:#f9fafb;font-size:12px;line-height:1.5;color:#6b7280">${esc(config.productName)} Support · <a href="${esc(config.publicUrl)}" style="color:${theme().support}">${esc(config.publicUrl.replace(/^https?:\/\//, ""))}</a><br>${o.en ? "Questions? Just reply to this email." : "Fragen? Antworte einfach auf diese Mail."}</td></tr>
</table></td></tr></table></body></html>`;
}
