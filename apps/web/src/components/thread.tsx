import { Check, FileText, Hash, Loader2, Lock, Mail, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { longDate, shortDate } from "@/utils/date";
import { loadDraft, saveDraft } from "@/utils/drafts";
import { t } from "@/utils/i18n";
import { cn } from "@/utils/tw";
import { Attachments } from "./attachments";
import { DynamicLabel, useDone } from "./knopf-effekte";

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

/** attachments below a message: images as previews, PDF as a button */
function Files({ files, right }: { files: MsgFile[]; right: boolean }) {
  return (
    <div className={cn("mt-2 flex flex-wrap items-start gap-2", right && "justify-end")}>
      {files.map((f) =>
        f.type.startsWith("image/") ? (
          <a key={f.url} href={f.url} target="_blank" rel="noopener noreferrer" title={f.name} className="block overflow-hidden rounded-xl border border-control-border bg-secondary">
            <img src={f.url} alt={f.name} loading="lazy" className="h-32 w-auto max-w-[14rem] object-cover" />
          </a>
        ) : (
          <a key={f.url} href={f.url} target="_blank" rel="noopener noreferrer" className="btn-outline flex max-w-full items-center gap-2 rounded-md px-3 py-2 font-medium">
            <FileText className="size-4 shrink-0" /> <span className="truncate">{f.name}</span>
          </a>
        ),
      )}
    </div>
  );
}

/** The server stores system lines in German (tickets are shared by both languages) */
const SYSTEM_EN: Record<string, string> = {
  "Vom Nutzer als erledigt markiert.": "Marked as solved by the person.",
  "Vom Support als erledigt markiert.": "Marked as solved by support.",
  "Vom Support wieder geöffnet.": "Reopened by support.",
  "Ticket in Discord geschlossen.": "Ticket closed in Discord.",
  "Ticket in Discord wieder geöffnet.": "Ticket reopened in Discord.",
};
export const systemText = (s: string) => t(s, SYSTEM_EN[s] ?? s);

/** History of a request. The person is always on the left, support always on the right, for both sides. */
export function Thread({ messages, team, personName }: { messages: Msg[]; team?: boolean; personName: string }) {
  return (
    <ol className="space-y-5">
      {messages.map((m) => {
        if (m.author === "system")
          return (
            <li key={m.id} className="text-center text-[15px] text-muted-foreground" title={longDate(m.createdAt)}>
              {systemText(m.body)} <span className="whitespace-nowrap">{shortDate(m.createdAt)}</span>
            </li>
          );
        const right = m.author !== "customer";
        const who =
          m.author === "support" ? (team && m.name ? m.name : "Support") : m.author === "note" ? t(`Notiz von ${m.name}`, `Note by ${m.name}`) : team ? m.name || personName : t("Du", "You");
        return (
          <li key={m.id} className={cn("flex flex-col", right ? "items-end pl-8 sm:pl-20" : "items-start pr-8 sm:pr-20")}>
            <div
              className={cn(
                "max-w-full rounded-2xl px-4 py-3 sm:px-5",
                m.author === "note" ? "rounded-br-[0.25rem] bg-orange-soft" : right ? "rounded-br-[0.25rem] bg-support-soft" : "rounded-bl-[0.25rem] bg-user-soft",
              )}
            >
              <p className="mb-1 flex flex-wrap items-center gap-x-2 text-sm">
                {m.author === "note" && <Lock className="size-3.5" aria-hidden />}
                <span className="font-bold">{who}</span>
                <span title={longDate(m.createdAt)}>{shortDate(m.createdAt)}</span>
                {m.via === "mail" && <span className="inline-flex items-center gap-1"><Mail className="size-3.5" /> {t("per Mail", "by email")}</span>}
                {m.via === "discord" && <span className="inline-flex items-center gap-1"><Hash className="size-3.5" /> Discord</span>}
              </p>
              <div className="msg-body max-w-[65ch] text-[17px] leading-relaxed">{m.body}</div>
            </div>
            {m.files && m.files.length > 0 && <Files files={m.files} right={right} />}
          </li>
        );
      })}
    </ol>
  );
}

export interface ReplyTools {
  text: string;
  busy: boolean;
  /** put text in at the cursor (canned replies) */
  insert: (s: string) => void;
  /** send like the main button, through another handler */
  sendWith: (handler: (text: string) => Promise<boolean>) => Promise<void>;
}

/** Reply field below the history. Unsent text is kept per request (`draftKey`). */
export function ReplyBox({
  onSend, placeholder, tools, extra, sendLabel, draftKey, attach, tone = "support",
}: {
  onSend: (text: string, files: File[]) => Promise<boolean>;
  placeholder: string;
  sendLabel?: string;
  draftKey: string;
  /** show the attachment button */
  attach?: boolean;
  /** note = internal, colored like notes in the history */
  tone?: "user" | "support" | "note";
  /** buttons on the left */
  tools?: (x: ReplyTools) => React.ReactNode;
  /** buttons next to "Send" */
  extra?: (x: ReplyTools) => React.ReactNode;
}) {
  const [text, setText] = useState(() => loadDraft(draftKey, ""));
  const [files, setFiles] = useState<File[]>([]);
  const area = useRef<HTMLTextAreaElement>(null);
  const [busy, setBusy] = useState(false);
  const [sent, showSent] = useDone();

  useEffect(() => saveDraft(draftKey, text), [draftKey, text]);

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
  async function sendWith(handler: (text: string, files: File[]) => Promise<boolean>) {
    if (!text.trim() || busy) return;
    setBusy(true);
    const ok = await handler(text, files).catch(() => false);
    setBusy(false);
    if (ok) {
      // right away, not through the effect: the view may be gone before it runs (next request opened meanwhile)
      saveDraft(draftKey, null);
      setText("");
      setFiles([]);
      showSent();
    }
  }
  const x: ReplyTools = { text, busy, insert, sendWith };

  return (
    <div className={cn("rounded-2xl border-2 bg-background p-2 focus-within:border-foreground", tone === "note" ? "border-orange bg-orange-soft" : tone === "user" ? "rounded-bl-[0.25rem] border-user-strong" : "rounded-br-[0.25rem] border-support")}>
      <textarea
        ref={area}
        id="reply"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void sendWith(onSend);
        }}
        rows={3}
        maxLength={20000}
        placeholder={placeholder}
        aria-label={placeholder}
        className="block max-h-[40dvh] min-h-20 w-full resize-none bg-transparent px-2.5 py-2 text-[17px] leading-relaxed outline-none [field-sizing:content]"
      />
      <div className="flex flex-wrap items-end gap-2 p-1">
        {attach && <Attachments files={files} setFiles={setFiles} compact />}
        {tools?.(x)}
        <div className="ml-auto flex flex-wrap justify-end gap-2">
          {extra?.(x)}
          <button
            type="button"
            onClick={() => void sendWith(onSend)}
            disabled={!text.trim() || busy}
            className={cn("btn-tactile btn-action flex h-11 items-center rounded-md px-5 font-bold disabled:opacity-50", sent && "disabled:opacity-100")}
          >
            <DynamicLabel state={busy ? "busy" : sent ? "sent" : "idle"}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : sent ? <Check className="size-4" /> : tone === "note" ? <Lock className="size-4" /> : <Send className="size-4" />}
              {busy ? t("Sendet …", "Sending …") : sent ? t("Gesendet", "Sent") : (sendLabel ?? t("Senden", "Send"))}
            </DynamicLabel>
          </button>
        </div>
      </div>
    </div>
  );
}
