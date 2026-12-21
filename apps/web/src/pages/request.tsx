import { Check, ChevronLeft, Link2, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { toast } from "sonner";
import { encodeFiles } from "@/components/attachments";
import { Shell, Spinner } from "@/components/shell";
import { ReplyBox, Thread, type Msg } from "@/components/thread";
import { TurnBar, type Status } from "@/components/turn";
import { api, type ApiError } from "@/utils/api";
import { categoryLabel, useCategories } from "@/utils/categories";
import { longDate } from "@/utils/date";
import { t } from "@/utils/i18n";
import { forgetLocalTicket, saveLocalTicket } from "@/utils/local-tickets";

interface Data {
  ticket: { id: string; number: number; subject: string; category: string; status: Status; email: string; createdAt: string };
  messages: Msg[];
}

/** A request through the personal link from the mail: /anfrage#token (token only after the #, never in the server log) */
export default function Request() {
  const { hash, search } = useLocation();
  const categories = useCategories();
  // /anfragen/:id = signed-in customer, /anfrage#token = personal link
  const { id } = useParams();
  const token = decodeURIComponent(hash.slice(1));
  const fresh = new URLSearchParams(search).get("neu");
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = id ? await api<Data>("/api/meine/lesen", { json: { id } }) : await api<Data>("/api/anfrage/lesen", { json: { token } });
      setData(d);
      document.title = `#${d.ticket.number} ${d.ticket.subject} · Support`;
      if (!id) saveLocalTicket({ token, number: d.ticket.number, subject: d.ticket.subject, at: d.ticket.createdAt });
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 404 && !id) forgetLocalTicket(token);
      setError(err.message);
    }
  }, [token, id]);

  useEffect(() => {
    if (!token && !id) return setError(t("Link unvollständig.", "Link incomplete."));
    void load();
    // new answers: check every 30 s while the page is visible
    const timer = setInterval(() => document.visibilityState === "visible" && void load(), 30_000);
    return () => clearInterval(timer);
  }, [load, token, id]);

  const who = id ? { id } : { token };
  const base = id ? "/api/meine" : "/api/anfrage";

  async function change(path: string, json: object, done: string) {
    try {
      const r = await api<{ messages: Msg[]; status: Status }>(`${base}/${path}`, { json: { ...who, ...json } });
      setData((d) => (d ? { ticket: { ...d.ticket, status: r.status }, messages: r.messages } : d));
      toast.success(done);
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    }
  }
  const reply = async (text: string, files: File[]) => change("antworten", { body: text, files: await encodeFiles(files) }, t("Gesendet.", "Sent."));

  const tk = data?.ticket;
  return (
    <Shell className="max-w-[56rem]">
      <Link to="/anfragen" className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-md px-1 font-semibold text-support underline-offset-4 hover:underline">
        <ChevronLeft className="size-5" /> {t("Meine Anfragen", "My requests")}
      </Link>

      {error ? (
        <div className="mt-4 rounded-2xl bg-orange-soft p-6 sm:p-8" role="alert">
          <p className="flex items-start gap-2.5 text-xl font-bold"><TriangleAlert className="mt-1 size-5 shrink-0 text-orange" /> {error}</p>
          <p className="mt-2">{t("Den vollständigen Link findest du in unserer Mail. Oder melde dich mit deiner Mail-Adresse an.", "You find the complete link in our email. Or sign in with your email address.")}</p>
          <Link to="/anmelden" className="btn-outline mt-5 inline-flex h-11 items-center rounded-md px-4 font-semibold">{t("Anmelden", "Sign in")}</Link>
        </div>
      ) : !data || !tk ? (
        <Spinner />
      ) : (
        <>
          <h1 className="mt-2 break-words text-4xl font-extrabold leading-[1.02] tracking-[-0.03em] sm:text-5xl">{tk.subject}</h1>
          <p className="mt-3 text-muted-foreground">
            <strong className="text-lg tabular-nums text-foreground">#{tk.number}</strong> {t("vom", "from")} {longDate(tk.createdAt)}, {t("Thema", "topic")}: {categoryLabel(categories, tk.category)}
          </p>

          <div className="mt-6"><TurnBar status={tk.status} person="" /></div>
          {fresh !== null && (
            <p className="mt-3 px-1">
              <strong>{t("Danke, deine Anfrage ist da.", "Thanks, we got your request.")}</strong>{" "}
              {fresh === "1"
                ? t(`Die Bestätigung mit dem Link zu dieser Seite ging an ${tk.email}.`, `The confirmation with the link to this page went to ${tk.email}.`)
                : t("Die Bestätigungs-Mail ging leider nicht raus. Setz dir für diese Seite ein Lesezeichen, hier siehst du die Antwort.", "The confirmation email could not be sent. Bookmark this page, the answer will show up here.")}
            </p>
          )}

          <div className="mt-8"><Thread messages={data.messages} personName={tk.email} /></div>

          <div className="mt-8">
            <ReplyBox
              key={tk.id}
              draftKey={`reply:${tk.id}`}
              tone="user"
              attach
              onSend={reply}
              placeholder={tk.status === "closed" ? t("Doch noch etwas? Schreib hier …", "Something else? Write here …") : tk.status === "open" ? t("Noch etwas ergänzen …", "Add something …") : t("Antwort schreiben …", "Write a reply …")}
            />
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            {tk.status !== "closed" && (
              <button type="button" onClick={() => void change("erledigt", {}, t("Als erledigt markiert.", "Marked as solved."))} className="btn-outline flex h-11 items-center gap-2 rounded-md px-4 font-semibold">
                <Check className="size-4.5" strokeWidth={3} /> {t("Hat sich erledigt", "It's solved")}
              </button>
            )}
            {!id && (
              <button
                type="button"
                onClick={() =>
                  void navigator.clipboard.writeText(`${window.location.origin}/anfrage#${token}`).then(
                    () => toast.success(t("Link kopiert. Wer ihn hat, sieht diese Anfrage.", "Link copied. Anyone who has it can see this request.")),
                    () => toast.error(t("Kopieren ging nicht.", "Could not copy.")),
                  )
                }
                className="btn-outline flex h-11 items-center gap-2 rounded-md px-4 font-semibold"
              >
                <Link2 className="size-4.5" /> {t("Persönlichen Link kopieren", "Copy personal link")}
              </button>
            )}
          </div>
        </>
      )}
    </Shell>
  );
}
