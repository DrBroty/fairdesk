import { CheckCircle2, ChevronLeft, MailCheck, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Shell, Spinner } from "@/components/shell";
import { StatusBadge, type Status } from "@/components/status-badge";
import { categoryLabel, useCategories } from "@/utils/categories";
import { ReplyBox, Thread, type Msg } from "@/components/thread";
import { api, ApiError } from "@/utils/api";
import { longDate } from "@/utils/date";
import { t } from "@/utils/i18n";
import { forgetLocalTicket, saveLocalTicket } from "@/utils/local-tickets";

interface Data {
  ticket: { id: string; number: number; subject: string; category: string; status: Status; email: string; createdAt: string };
  messages: Msg[];
}

/** Eine Anfrage über den persönlichen Link aus der Mail: /anfrage#token (Token nur im #, landet nicht im Server-Log) */
export default function Request() {
  const { hash, search } = useLocation();
  const categories = useCategories();
  // /anfragen/:id = angemeldeter Kunde, /anfrage#token = persönlicher Link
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
    // neue Antworten: alle 30 s nachsehen, solange die Seite sichtbar ist
    const timer = setInterval(() => document.visibilityState === "visible" && void load(), 30_000);
    return () => clearInterval(timer);
  }, [load, token, id]);

  async function reply(text: string) {
    try {
      const r = await api<{ messages: Msg[]; status: Status }>(id ? "/api/meine/antworten" : "/api/anfrage/antworten", { json: id ? { id, body: text } : { token, body: text } });
      setData((d) => (d ? { ticket: { ...d.ticket, status: r.status }, messages: r.messages } : d));
      toast.success(t("Gesendet.", "Sent."));
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    }
  }

  return (
    <Shell>
      <Link to="/anfragen" className="-ml-1 inline-flex items-center gap-0.5 rounded-md px-1 py-0.5 text-[15px] font-medium text-blue hover:bg-secondary">
        <ChevronLeft className="size-4" /> {t("Meine Anfragen", "My requests")}
      </Link>

      {error ? (
        <div className="py-16 text-center">
          <TriangleAlert className="mx-auto size-8 text-orange" />
          <p className="mt-2 text-lg font-semibold">{error}</p>
        </div>
      ) : !data ? (
        <Spinner />
      ) : (
        <>
          {fresh !== null && (
            <div className="mt-4 flex gap-3 rounded-xl bg-secondary p-4">
              <MailCheck className="mt-0.5 size-5 shrink-0 text-green" />
              <div>
                <p className="font-semibold">{t(`Danke! Deine Anfrage hat die Nummer #${data.ticket.number}.`, `Thanks! Your request has the number #${data.ticket.number}.`)}</p>
                <p className="mt-1 text-muted-foreground">
                  {fresh === "1"
                    ? t(`Wir haben dir eine Bestätigung an ${data.ticket.email} geschickt. Die Antwort kommt auch dorthin.`, `We sent a confirmation to ${data.ticket.email}. The answer goes there too.`)
                    : t("Die Bestätigungs-Mail ging leider nicht raus. Merk dir diese Seite (Lesezeichen), hier siehst du die Antwort.", "The confirmation email could not be sent. Bookmark this page, the answer will show up here.")}
                </p>
              </div>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-start gap-x-3 gap-y-1">
            <h1 className="min-w-0 flex-1 basis-60 text-2xl font-bold leading-tight tracking-tight sm:text-3xl">{data.ticket.subject}</h1>
            <StatusBadge status={data.ticket.status} className="mt-1.5" />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            #{data.ticket.number} · {categoryLabel(categories, data.ticket.category)} · {longDate(data.ticket.createdAt)}
          </p>

          <div className="mt-6">
            <Thread messages={data.messages} customerName={data.ticket.email} />
          </div>

          <div className="mt-6">
            {data.ticket.status === "closed" ? (
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-secondary p-4">
                <CheckCircle2 className="size-5 text-green" />
                <p className="min-w-0 flex-1">{t("Erledigt. Noch etwas? Schreib einfach, dann öffnen wir sie wieder.", "Done. Anything else? Just write and we'll reopen it.")}</p>
              </div>
            ) : null}
            <div className="mt-3">
              <ReplyBox onSend={reply} placeholder={t("Antwort schreiben …", "Write a reply …")}>
                {() => null}
              </ReplyBox>
            </div>
          </div>
        </>
      )}
    </Shell>
  );
}
