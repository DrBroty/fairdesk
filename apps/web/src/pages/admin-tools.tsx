import { ChevronLeft, Loader2, Pencil, Plus, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ask } from "@/components/confirm";
import { Header, Spinner } from "@/components/shell";
import { api } from "@/utils/api";
import { useAuth } from "@/utils/auth";
import { shortDate } from "@/utils/date";

// Textbausteine und Artikel-Feedback im Support-Postfach. Nur Deutsch (nur der Betreiber nutzt das).

const field = "w-full rounded-xl border border-border bg-secondary px-3.5 py-2.5 text-[16px] outline-none transition focus:border-blue focus:bg-background";

/** Rahmen für Admin-Seiten: Anmeldung prüfen, Kopfzeile, Zurück zum Postfach */
function AdminPage({ title, children }: { title: string; children: React.ReactNode }) {
  const { state } = useAuth();
  useEffect(() => {
    document.title = `${title} · Support-Postfach`;
  }, [title]);
  if (state.status === "loading") return <Spinner />;
  return (
    <div className="flex min-h-full flex-col">
      <Header />
      {state.status !== "in" || !state.user.admin ? (
        <p className="p-10 text-center text-lg font-semibold">Nur für den Support.</p>
      ) : (
        <main className="w-full flex-1 px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 lg:px-10">
          <Link to="/admin" className="-ml-1 mb-2 inline-flex items-center gap-0.5 rounded-md px-1 py-0.5 text-[15px] font-medium text-blue underline underline-offset-2 hover:bg-secondary">
            <ChevronLeft className="size-4" /> Postfach
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          {children}
        </main>
      )}
    </div>
  );
}

interface Snippet {
  id: string;
  title: string;
  body: string;
}

function SnippetForm({ start, onDone, onCancel }: { start?: Snippet; onDone: () => void; onCancel: () => void }) {
  const [title, setTitle] = useState(start?.title ?? "");
  const [body, setBody] = useState(start?.body ?? "");
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api("/api/admin/bausteine", { json: { id: start?.id, title, body } });
      toast.success("Gespeichert.");
      onDone();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className="space-y-3 rounded-xl border border-border p-4">
      <div>
        <label htmlFor="sn-title" className="mb-1.5 block font-semibold">Name</label>
        <input id="sn-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required placeholder="z. B. Mails kommen nicht an" className={field} />
      </div>
      <div>
        <label htmlFor="sn-body" className="mb-1.5 block font-semibold">Text</label>
        <textarea id="sn-body" value={body} onChange={(e) => setBody(e.target.value)} rows={6} maxLength={10000} required placeholder={"Hallo {name},\n\n…"} className={`${field} resize-y leading-relaxed`} />
        <p className="mt-1.5 text-sm text-muted-foreground">
          <code className="rounded bg-secondary px-1">{"{name}"}</code> wird beim Einfügen durch den Vornamen ersetzt.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || !title.trim() || !body.trim()} className="flex items-center gap-1.5 btn-tactile rounded-md bg-blue px-4 py-2 font-semibold text-blue-foreground disabled:opacity-50">
          {busy && <Loader2 className="size-4 animate-spin" />} Speichern
        </button>
        <button type="button" onClick={onCancel} className="btn-outline rounded-md px-4 py-2 font-medium">Abbrechen</button>
      </div>
    </form>
  );
}

export function AdminSnippets() {
  const [list, setList] = useState<Snippet[] | null>(null);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const { state } = useAuth();
  const isAdmin = state.status === "in" && state.user.admin;

  const load = () => api<Snippet[]>("/api/admin/bausteine").then(setList).catch((e: Error) => toast.error(e.message));
  useEffect(() => {
    if (isAdmin) void load();
  }, [isAdmin]);

  async function remove(sn: Snippet) {
    if (!(await ask({ title: `Textbaustein „${sn.title}“ löschen?`, text: "Das geht nicht rückgängig.", confirmLabel: "Löschen", cancelLabel: "Abbrechen", danger: true }))) return;
    // optimistisch: verschwindet sofort, bei Fehler lädt die Liste neu
    setList((l) => l?.filter((x) => x.id !== sn.id) ?? l);
    try {
      await api(`/api/admin/bausteine/${sn.id}`, { method: "DELETE" });
      toast.success("Gelöscht.");
    } catch (e) {
      toast.error((e as Error).message);
    }
    void load();
  }

  return (
    <AdminPage title="Textbausteine">
      <p className="mt-1 text-[15px] text-muted-foreground">Fertige Antworten. Im Antwort-Feld über „Baustein“ einfügen.</p>
      <div className="mt-5 space-y-3">
        {editing === "new" ? (
          <SnippetForm onDone={() => { setEditing(null); void load(); }} onCancel={() => setEditing(null)} />
        ) : (
          <button type="button" onClick={() => setEditing("new")} className="flex items-center gap-1.5 btn-tactile rounded-md bg-blue px-4 py-2 font-semibold text-blue-foreground">
            <Plus className="size-4" /> Neuer Baustein
          </button>
        )}
        {list === null ? (
          <Spinner />
        ) : list.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">Noch keine Textbausteine.</p>
        ) : (
          <ul className="space-y-3">
            {list.map((sn) =>
              editing === sn.id ? (
                <li key={sn.id}>
                  <SnippetForm start={sn} onDone={() => { setEditing(null); void load(); }} onCancel={() => setEditing(null)} />
                </li>
              ) : (
                <li key={sn.id} className="rounded-xl bg-secondary p-4">
                  <div className="flex flex-wrap items-start gap-2">
                    <p className="min-w-0 flex-1 basis-40 font-semibold">{sn.title}</p>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setEditing(sn.id)} className="btn-outline flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium">
                        <Pencil className="size-4" /> Ändern
                      </button>
                      <button type="button" onClick={() => void remove(sn)} aria-label={`${sn.title} löschen`} className="btn-danger grid size-8 place-items-center rounded-md">
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-2 line-clamp-4 whitespace-pre-wrap break-words text-[15px] text-muted-foreground">{sn.body}</p>
                </li>
              ),
            )}
          </ul>
        )}
      </div>
    </AdminPage>
  );
}

interface FeedbackData {
  perArticle: { slug: string; title: string; yes: number; no: number }[];
  comments: { slug: string; title: string; lang: string; comment: string; createdAt: string }[];
}

export function AdminFeedback() {
  const [data, setData] = useState<FeedbackData | null>(null);
  const { state } = useAuth();
  const isAdmin = state.status === "in" && state.user.admin;
  useEffect(() => {
    if (isAdmin) api<FeedbackData>("/api/admin/artikel-feedback").then(setData).catch((e: Error) => toast.error(e.message));
  }, [isAdmin]);

  return (
    <AdminPage title="Artikel-Feedback">
      <p className="mt-1 text-[15px] text-muted-foreground">„Hat das geholfen?“ der letzten 90 Tage. Oben die Artikel mit den meisten Nein.</p>
      {data === null ? (
        <Spinner />
      ) : data.perArticle.length === 0 ? (
        <p className="py-10 text-center text-muted-foreground">Noch keine Antworten.</p>
      ) : (
        <>
          <ul className="mt-5 divide-y divide-border rounded-xl border border-border">
            {data.perArticle.map((a) => (
              <li key={a.slug} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                <Link to={`/artikel/${a.slug}`} className="min-w-0 flex-1 basis-48 font-semibold underline underline-offset-2">{a.title}</Link>
                <span className="flex items-center gap-1 text-green" title="Ja"><ThumbsUp className="size-4" /> {a.yes}</span>
                <span className="flex items-center gap-1 text-red" title="Nein"><ThumbsDown className="size-4" /> {a.no}</span>
              </li>
            ))}
          </ul>
          <h2 className="mt-8 text-lg font-bold">Was hat gefehlt?</h2>
          {data.comments.length === 0 ? (
            <p className="mt-2 text-muted-foreground">Noch keine Hinweise.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {data.comments.map((c, i) => (
                <li key={i} className="rounded-xl bg-secondary p-4">
                  <p className="text-sm text-muted-foreground">
                    <Link to={`/artikel/${c.slug}`} className="font-semibold text-foreground underline underline-offset-2">{c.title}</Link> · {shortDate(c.createdAt)}
                    {c.lang === "en" && " · Englisch"}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap break-words">{c.comment}</p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </AdminPage>
  );
}
