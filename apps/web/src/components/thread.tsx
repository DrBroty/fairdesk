import { Check, FileText, Hash, Info, Loader2, Lock, Mail, Send } from "lucide-react";
import { useRef, useState } from "react";
import { longDate, shortDate } from "@/utils/date";
import { t } from "@/utils/i18n";
import { cn } from "@/utils/tw";
import { DynamicLabel, useDone } from "./knopf-effekte";
import { SupportLogo } from "./logo";

export interface Msg {
  id: string;
  author: "customer" | "support" | "note" | "system";
  name: string;
  body: string;
  via: "web" | "mail" | "discord";
  createdAt: string;
  files?: MsgFile[];
}

export interface MsgFile {
  url: string;
  name: string;
  type: string;
  size: number;
}

/** Anhänge unter einer Nachricht: Bilder als Vorschau, PDF als Knopf */
function Files({ files, mine }: { files: MsgFile[]; mine: boolean }) {
  return (
    <div className={cn("mt-2 flex flex-wrap items-start gap-2", mine && "justify-end")}>
      {files.map((f) =>
        f.type.startsWith("image/") ? (
          <a key={f.url} href={f.url} target="_blank" rel="noopener noreferrer" title={f.name} className="block overflow-hidden rounded-xl border border-border bg-secondary">
            <img src={f.url} alt={f.name} loading="lazy" className="h-28 w-auto max-w-[12rem] object-cover" />
          </a>
        ) : (
          <a key={f.url} href={f.url} target="_blank" rel="noopener noreferrer" className="btn-secondary flex max-w-full items-center gap-2 rounded-xl px-3 py-2 text-[15px] font-medium">
            <FileText className="size-4 shrink-0" /> <span className="truncate">{f.name}</span>
          </a>
        ),
      )}
    </div>
  );
}

/** Verlauf einer Anfrage. Kunde: eigene Nachrichten rechts. Support (admin): Kunde links, Support rechts. */
export function Thread({ messages, admin, customerName }: { messages: Msg[]; admin?: boolean; customerName: string }) {
  return (
    <ol className="space-y-4">
      {messages.map((m) => {
        if (m.author === "system")
          return (
            <li key={m.id} className="flex justify-center px-2">
              <p className="inline-flex max-w-full items-start gap-1.5 rounded-xl bg-secondary px-3 py-1.5 text-center text-[13px] font-medium text-muted-foreground" title={longDate(m.createdAt)}>
                <Info className="mt-0.5 size-3.5 shrink-0" /> <span>{m.body}</span>
              </p>
            </li>
          );
        const mine = admin ? m.author !== "customer" : m.author === "customer";
        const who =
          m.author === "support"
            ? admin ? `${t("Support", "Support")}${m.name ? ` · ${m.name}` : ""}` : "Support"
            : m.author === "note"
              ? `${t("Interne Notiz", "Internal note")} · ${m.name}`
              : admin ? m.name || customerName : t("Du", "You");
        return (
          <li key={m.id} className={cn("flex gap-2.5", mine && "flex-row-reverse")}>
            {m.author === "support" ? (
              <SupportLogo className="mt-5 size-8 shrink-0" />
            ) : m.author === "note" ? (
              <span className="mt-5 grid size-8 shrink-0 place-items-center rounded-md bg-orange text-background"><Lock className="size-4" /></span>
            ) : !admin ? null : (
              <span className="mt-5 grid size-8 shrink-0 place-items-center rounded-md bg-fill text-sm font-semibold">{(who[0] ?? "?").toUpperCase()}</span>
            )}
            <div className={cn("min-w-0 max-w-[85%] sm:max-w-[75%]", mine && "text-right")}>
              <p className="mb-1 flex flex-wrap items-center gap-x-1.5 px-1 text-xs text-muted-foreground" style={{ justifyContent: mine ? "flex-end" : undefined }}>
                <span className="font-semibold text-foreground">{who}</span>
                <span title={longDate(m.createdAt)}>{shortDate(m.createdAt)}</span>
                {m.via === "mail" && (
                  <span className="inline-flex items-center gap-0.5" title={t("per Mail", "by email")}>
                    <Mail className="size-3" /> {t("Mail", "email")}
                  </span>
                )}
                {m.via === "discord" && (
                  <span className="inline-flex items-center gap-0.5" title="Discord">
                    <Hash className="size-3" /> Discord
                  </span>
                )}
              </p>
              <div
                className={cn(
                  "msg-body inline-block rounded-xl px-4 py-2.5 text-left text-[16px] leading-relaxed",
                  m.author === "note" ? "border border-dashed border-orange bg-orange/10" : mine ? "bg-blue text-blue-foreground" : "bg-secondary",
                  mine ? "rounded-tr-md" : "rounded-tl-md",
                )}
              >
                {m.body}
              </div>
              {m.files && m.files.length > 0 && <Files files={m.files} mine={mine} />}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Antwort-Feld unter dem Verlauf */
export function ReplyBox({
  onSend, placeholder, children, sendLabel,
}: {
  onSend: (text: string) => Promise<boolean>;
  placeholder: string;
  sendLabel?: string;
  /** weitere Knöpfe/Schalter neben „Senden“ */
  children?: (text: string, clear: () => void, busy: boolean, setBusy: (b: boolean) => void, insert: (s: string) => void) => React.ReactNode;
}) {
  const [text, setText] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  /** Text an der Schreibmarke einfügen (Textbausteine) */
  function insert(snippet: string) {
    const el = area.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = (text.slice(0, start) + snippet + text.slice(end)).slice(0, 20000);
    setText(next);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = Math.min(start + snippet.length, next.length);
      el.setSelectionRange(pos, pos);
    });
  }
  const [busy, setBusy] = useState(false);
  const [sent, showSent] = useDone();
  async function send() {
    if (!text.trim() || busy) return;
    setBusy(true);
    const ok = await onSend(text).catch(() => false);
    setBusy(false);
    if (ok) {
      setText("");
      showSent();
    }
  }
  return (
    <div className="rounded-xl border border-border bg-background p-2 focus-within:border-blue">
      <textarea
        ref={area}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
        }}
        rows={4}
        maxLength={20000}
        placeholder={placeholder}
        aria-label={placeholder}
        className="w-full resize-y bg-transparent px-2 py-1.5 text-[16px] leading-relaxed outline-none"
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        {children?.(text, () => setText(""), busy, setBusy, insert)}
        <button
          type="button"
          onClick={() => void send()}
          disabled={!text.trim() || busy}
          className={cn("flex items-center gap-1.5 btn-tactile rounded-md bg-blue px-4 py-2 font-semibold text-blue-foreground disabled:opacity-50", sent && "disabled:opacity-100")}
        >
          <DynamicLabel state={busy ? "busy" : sent ? "sent" : "idle"}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : sent ? <Check className="size-4" /> : <Send className="size-4" />}
            {busy ? t("Sendet …", "Sending …") : sent ? t("Gesendet", "Sent") : (sendLabel ?? t("Senden", "Send"))}
          </DynamicLabel>
        </button>
      </div>
    </div>
  );
}
