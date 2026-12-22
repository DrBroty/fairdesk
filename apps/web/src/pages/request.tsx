import { Check, ChevronLeft, Link2, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { encodeFiles } from "@/components/attachments";
import { Shell, Spinner } from "@/components/shell";
import { ReplyBox, Thread, type Msg } from "@/components/thread";
import { TurnBar, type Status } from "@/components/turn";
import { api, type ApiError } from "@/utils/api";
import { rememberTarget } from "@/utils/after-login";
import { categoryLabel, useCategories } from "@/utils/categories";
import { longDate } from "@/utils/date";
import { t } from "@/utils/i18n";
import { forgetLocalTicket, saveLocalTicket } from "@/utils/local-tickets";
import { localTokenOf } from "@/utils/my-tickets";

interface Data {
  ticket: { id: string; number: number; subject: string; category: string; status: Status; email: string; createdAt: string };
  messages: Msg[];
}

/**
 * One request of one's own:
 *  /anfrage#token   personal link from the mail (token only after the #, never in the server log)
 *  /anfragen/:id    signed in with the address of the request, or on a device that knows the personal link
 */
export default function Request() {
  const { id } = useParams();
  const { hash } = useLocation();
  // another link in the same tab is another request: start fresh
  return <View key={id ?? hash} id={id} token={hash.slice(1)} />;
}

function View({ id, token }: { id?: string; token: string }) {
  const { search } = useLocation();
  const navigate = useNavigate();
  const categories = useCategories();
  const fresh = new URLSearchParams(search).get("neu");
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<{ text: string; status: number } | null>(null);

  const load = useCallback(async () => {
    try {
      const d = id ? await api<Data>("/api/meine/lesen", { json: { id } }) : await api<Data>("/api/anfrage/lesen", { json: { token } });
      setData(d);
      setError(null);
      document.title = `#${d.ticket.number} ${d.ticket.subject} · Support`;
      if (!id) saveLocalTicket({ token, number: d.ticket.number, subject: d.ticket.subject, at: d.ticket.createdAt });
    } catch (e) {
      const err = e as ApiError;
      const gone = err.status === 404 || err.status === 401;
      if (gone && id) {
        const own = await localTokenOf(id).catch(() => null);
        if (own) return navigate(`/anfrage#${own}`, { replace: true });
      }
      if (err.status === 404 && !id) forgetLocalTicket(token);
      // offline for a moment: keep the conversation on screen, the next check in 30 s tries again
      if (gone) setData(null);
      setError({ text: err.message, status: err.status });
    }
  }, [token, id, navigate]);

  useEffect(() => {
    if (!token && !id) return setError({ text: t("Link unvollständig.", "Link incomplete."), status: 404 });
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

      {error && !data ? (
        error.status === 401 ? (
          <div className="side-user mt-4 p-6 sm:p-10">
            <h1 className="text-4xl font-extrabold leading-[1.02] tracking-[-0.03em]">{t("Kurz anmelden, dann siehst du deine Anfrage", "Sign in to see your request")}</h1>
            <p className="mt-3 text-lg text-user-muted">{t("Mit der Mail-Adresse, an die unsere Antwort ging. Du bekommst einen Link, kein Passwort nötig.", "Use the email address our answer went to. You get a link, no password needed.")}</p>
            <Link to="/anmelden" onClick={() => rememberTarget(`/anfragen/${id}`)} className="btn-tactile btn-action mt-7 inline-flex h-13 items-center rounded-md px-6 text-lg font-bold">{t("Anmelden", "Sign in")}</Link>
          </div>
        ) : (
          <div className="mt-4 rounded-2xl bg-orange-soft p-6 sm:p-8" role="alert">
            <h1 className="flex items-start gap-2.5 text-xl font-bold"><TriangleAlert className="mt-1 size-5 shrink-0 text-orange" /> {error.text}</h1>
            {error.status === 404 && (
              <>
                <p className="mt-2">
                  {id
                    ? t("Sie gehört zu einer anderen Mail-Adresse oder wurde gelöscht.", "It belongs to another email address or was deleted.")
                    : t("Den vollständigen Link findest du in unserer Mail. Oder melde dich mit deiner Mail-Adresse an.", "You find the complete link in our email. Or sign in with your email address.")}
                </p>
                <Link to={id ? "/anfragen" : "/anmelden"} className="btn-outline mt-5 inline-flex h-11 items-center rounded-md px-4 font-semibold">{id ? t("Meine Anfragen", "My requests") : t("Anmelden", "Sign in")}</Link>
              </>
            )}
          </div>
        )
      ) : !data || !tk ? (
        <Spinner />
      ) : (
        <>
          <h1 className="mt-2 break-words text-4xl font-extrabold leading-[1.02] tracking-[-0.03em] sm:text-5xl">{tk.subject}</h1>
          <p className="mt-3 text-muted-foreground">
            <strong className="text-lg tabular-nums text-foreground">#{tk.number}</strong> {t("vom", "from")} {longDate(tk.createdAt)}, {t("Thema", "topic")}: {categoryLabel(categories, tk.category)}
            {tk.email && <>. {t("Antworten gehen an", "Answers go to")} <span className="break-all">{tk.email}</span></>}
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
