import { ArrowDown, ArrowUp, ChevronLeft, Eye, EyeOff, Loader2, Pencil, Plus, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ask } from "@/components/confirm";
import { Header, Spinner } from "@/components/shell";
import { api } from "@/utils/api";
import { useAuth } from "@/utils/auth";
import { getCategories } from "@/utils/categories";
import { shortDate } from "@/utils/date";
import { t } from "@/utils/i18n";
import { cn } from "@/utils/tw";

// Textbausteine, Kategorien und Artikel-Feedback im Support-Postfach. Deutsch + Englisch (t()).

const field = "w-full rounded-xl border border-border bg-secondary px-3.5 py-2.5 text-[16px] outline-none transition focus:border-blue focus:bg-background";

/** Rahmen für Admin-Seiten: Anmeldung prüfen, Kopfzeile, Zurück zum Postfach */
function AdminPage({ title, children }: { title: string; children: React.ReactNode }) {
  const { state } = useAuth();
  useEffect(() => {
    document.title = `${title} · ${t("Support-Postfach", "Support inbox")}`;
  }, [title]);
  if (state.status === "loading") return <Spinner />;
  return (
    <div className="flex min-h-full flex-col">
      <Header />
      {state.status !== "in" || !state.user.admin ? (
        <p className="p-10 text-center text-lg font-semibold">{t("Nur für den Support.", "Support team only.")}</p>
      ) : (
        <main className="w-full flex-1 px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 lg:px-10">
          <Link to="/admin" className="-ml-1 mb-2 inline-flex items-center gap-0.5 rounded-md px-1 py-0.5 text-[15px] font-medium text-blue underline underline-offset-2 hover:bg-secondary">
            <ChevronLeft className="size-4" /> {t("Postfach", "Inbox")}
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
      toast.success(t("Gespeichert.", "Saved."));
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
        <label htmlFor="sn-title" className="mb-1.5 block font-semibold">{t("Name", "Name")}</label>
        <input id="sn-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required placeholder={t("z. B. Mails kommen nicht an", "e.g. Emails do not arrive")} className={field} />
      </div>
      <div>
        <label htmlFor="sn-body" className="mb-1.5 block font-semibold">Text</label>
        <textarea id="sn-body" value={body} onChange={(e) => setBody(e.target.value)} rows={6} maxLength={10000} required placeholder={t("Hallo {name},\n\n…", "Hi {name},\n\n…")} className={`${field} resize-y leading-relaxed`} />
        <p className="mt-1.5 text-sm text-muted-foreground">
          <code className="rounded bg-secondary px-1">{"{name}"}</code> {t("wird beim Einfügen durch den Vornamen ersetzt.", "is replaced by the first name when inserted.")}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || !title.trim() || !body.trim()} className="flex items-center gap-1.5 btn-tactile rounded-md bg-blue px-4 py-2 font-semibold text-blue-foreground disabled:opacity-50">
          {busy && <Loader2 className="size-4 animate-spin" />} {t("Speichern", "Save")}
        </button>
        <button type="button" onClick={onCancel} className="btn-outline rounded-md px-4 py-2 font-medium">{t("Abbrechen", "Cancel")}</button>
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
    if (!(await ask({ title: t(`Textbaustein „${sn.title}“ löschen?`, `Delete canned reply “${sn.title}”?`), text: t("Das geht nicht rückgängig.", "This cannot be undone."), confirmLabel: t("Löschen", "Delete"), cancelLabel: t("Abbrechen", "Cancel"), danger: true }))) return;
    // optimistisch: verschwindet sofort, bei Fehler lädt die Liste neu
    setList((l) => l?.filter((x) => x.id !== sn.id) ?? l);
    try {
      await api(`/api/admin/bausteine/${sn.id}`, { method: "DELETE" });
      toast.success(t("Gelöscht.", "Deleted."));
    } catch (e) {
      toast.error((e as Error).message);
    }
    void load();
  }

  return (
    <AdminPage title={t("Textbausteine", "Canned replies")}>
      <p className="mt-1 text-[15px] text-muted-foreground">{t("Fertige Antworten. Im Antwort-Feld über „Baustein“ einfügen.", "Ready-made answers. Insert them with “Snippet” in the answer box.")}</p>
      <div className="mt-5 space-y-3">
        {editing === "new" ? (
          <SnippetForm onDone={() => { setEditing(null); void load(); }} onCancel={() => setEditing(null)} />
        ) : (
          <button type="button" onClick={() => setEditing("new")} className="flex items-center gap-1.5 btn-tactile rounded-md bg-blue px-4 py-2 font-semibold text-blue-foreground">
            <Plus className="size-4" /> {t("Neuer Baustein", "New canned reply")}
          </button>
        )}
        {list === null ? (
          <Spinner />
        ) : list.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">{t("Noch keine Textbausteine.", "No canned replies yet.")}</p>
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
                        <Pencil className="size-4" /> {t("Ändern", "Edit")}
                      </button>
                      <button type="button" onClick={() => void remove(sn)} aria-label={t(`${sn.title} löschen`, `Delete ${sn.title}`)} className="btn-danger grid size-8 place-items-center rounded-md">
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
    <AdminPage title={t("Artikel-Feedback", "Article feedback")}>
      <p className="mt-1 text-[15px] text-muted-foreground">{t("„Hat das geholfen?“ der letzten 90 Tage. Oben die Artikel mit den meisten Nein.", "“Was this helpful?” for the last 90 days. Articles with the most No at the top.")}</p>
      {data === null ? (
        <Spinner />
      ) : data.perArticle.length === 0 ? (
        <p className="py-10 text-center text-muted-foreground">{t("Noch keine Antworten.", "No answers yet.")}</p>
      ) : (
        <>
          <ul className="mt-5 divide-y divide-border rounded-xl border border-border">
            {data.perArticle.map((a) => (
              <li key={a.slug} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                <Link to={`/artikel/${a.slug}`} className="min-w-0 flex-1 basis-48 font-semibold underline underline-offset-2">{a.title}</Link>
                <span className="flex items-center gap-1 text-green" title={t("Ja", "Yes")}><ThumbsUp className="size-4" /> {a.yes}</span>
                <span className="flex items-center gap-1 text-red" title={t("Nein", "No")}><ThumbsDown className="size-4" /> {a.no}</span>
              </li>
            ))}
          </ul>
          <h2 className="mt-8 text-lg font-bold">{t("Was hat gefehlt?", "What was missing?")}</h2>
          {data.comments.length === 0 ? (
            <p className="mt-2 text-muted-foreground">{t("Noch keine Hinweise.", "No comments yet.")}</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {data.comments.map((c, i) => (
                <li key={i} className="rounded-xl bg-secondary p-4">
                  <p className="text-sm text-muted-foreground">
                    <Link to={`/artikel/${c.slug}`} className="font-semibold text-foreground underline underline-offset-2">{c.title}</Link> · {shortDate(c.createdAt)}
                    {c.lang === "en" ? t(" · Englisch", " · English") : t(" · Deutsch", " · German")}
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

interface AdminCategory {
  id: string;
  de: string;
  en: string;
  active: boolean;
  tickets: number;
}

function CategoryForm({ start, onDone, onCancel }: { start?: AdminCategory; onDone: () => void; onCancel: () => void }) {
  const [de, setDe] = useState(start?.de ?? "");
  const [en, setEn] = useState(start?.en ?? "");
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api("/api/admin/kategorien", { json: { id: start?.id, de, en } });
      getCategories(true).catch(() => {});
      toast.success(t("Gespeichert.", "Saved."));
      onDone();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className="space-y-3 rounded-xl border border-border p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="cat-de" className="mb-1.5 block font-semibold">{t("Name (Deutsch)", "Name (German)")}</label>
          <input id="cat-de" value={de} onChange={(e) => setDe(e.target.value)} maxLength={40} required placeholder={t("z. B. Lieferung", "e.g. Lieferung")} className={field} />
        </div>
        <div>
          <label htmlFor="cat-en" className="mb-1.5 block font-semibold">{t("Name (Englisch)", "Name (English)")}</label>
          <input id="cat-en" value={en} onChange={(e) => setEn(e.target.value)} maxLength={40} placeholder="e.g. Delivery" className={field} />
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{t("Leer bei Englisch = deutscher Name auch auf Englisch.", "English empty = German name is used in English too.")}</p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || !de.trim()} className="flex items-center gap-1.5 btn-tactile rounded-md bg-blue px-4 py-2 font-semibold text-blue-foreground disabled:opacity-50">
          {busy && <Loader2 className="size-4 animate-spin" />} {t("Speichern", "Save")}
        </button>
        <button type="button" onClick={onCancel} className="btn-outline rounded-md px-4 py-2 font-medium">{t("Abbrechen", "Cancel")}</button>
      </div>
    </form>
  );
}

export function AdminCategories() {
  const [list, setList] = useState<AdminCategory[] | null>(null);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const { state } = useAuth();
  const isAdmin = state.status === "in" && state.user.admin;

  const load = () => api<AdminCategory[]>("/api/admin/kategorien").then(setList).catch((e: Error) => toast.error(e.message));
  useEffect(() => {
    if (isAdmin) void load();
  }, [isAdmin]);

  async function move(i: number, by: -1 | 1) {
    if (!list) return;
    const next = [...list];
    const [c] = next.splice(i, 1);
    next.splice(i + by, 0, c!);
    setList(next);
    try {
      await api("/api/admin/kategorien/reihenfolge", { json: { ids: next.map((x) => x.id) } });
      getCategories(true).catch(() => {});
    } catch (e) {
      toast.error((e as Error).message);
      void load();
    }
  }

  async function toggle(c: AdminCategory) {
    try {
      await api(`/api/admin/kategorien/${c.id}`, { method: "PATCH", json: { active: !c.active } });
      getCategories(true).catch(() => {});
      toast.success(c.active ? t("Ausgeblendet.", "Hidden.") : t("Wieder sichtbar.", "Visible again."));
    } catch (e) {
      toast.error((e as Error).message);
    }
    void load();
  }

  const iconBtn = "btn-outline grid size-8 place-items-center rounded-md disabled:opacity-40";
  return (
    <AdminPage title={t("Kategorien", "Categories")}>
      <p className="mt-1 text-[15px] text-muted-foreground">{t("Themen im Formular „Problem melden“ und in Discord. Ausgeblendete Kategorien behalten ihre alten Anfragen.", "Topics in “Report a problem” and in Discord. Hidden categories keep their old requests.")}</p>
      <div className="mt-5 space-y-3">
        {editing === "new" ? (
          <CategoryForm onDone={() => { setEditing(null); void load(); }} onCancel={() => setEditing(null)} />
        ) : (
          <button type="button" onClick={() => setEditing("new")} className="flex items-center gap-1.5 btn-tactile rounded-md bg-blue px-4 py-2 font-semibold text-blue-foreground">
            <Plus className="size-4" /> {t("Neue Kategorie", "New category")}
          </button>
        )}
        {list === null ? (
          <Spinner />
        ) : (
          <ul className="space-y-3">
            {list.map((c, i) =>
              editing === c.id ? (
                <li key={c.id}>
                  <CategoryForm start={c} onDone={() => { setEditing(null); void load(); }} onCancel={() => setEditing(null)} />
                </li>
              ) : (
                <li key={c.id} className={cn("rounded-xl bg-secondary p-4", !c.active && "opacity-70")}>
                  <div className="flex flex-wrap items-start gap-2">
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="font-semibold">
                        {c.de}
                        {!c.active && <span className="ml-2 rounded-md bg-fill px-2 py-0.5 text-xs font-semibold text-muted-foreground">{t("ausgeblendet", "hidden")}</span>}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {c.en} · {c.tickets === 1 ? t("1 Anfrage", "1 request") : t(`${c.tickets} Anfragen`, `${c.tickets} requests`)}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => void move(i, -1)} disabled={i === 0} aria-label={t(`${c.de} nach oben`, `Move ${c.de} up`)} className={iconBtn}>
                        <ArrowUp className="size-4" />
                      </button>
                      <button type="button" onClick={() => void move(i, 1)} disabled={i === list.length - 1} aria-label={t(`${c.de} nach unten`, `Move ${c.de} down`)} className={iconBtn}>
                        <ArrowDown className="size-4" />
                      </button>
                      <button type="button" onClick={() => setEditing(c.id)} aria-label={t(`${c.de} ändern`, `Edit ${c.de}`)} className={iconBtn}>
                        <Pencil className="size-4" />
                      </button>
                      {c.id !== "anderes" && (
                        <button type="button" onClick={() => void toggle(c)} aria-label={c.active ? t(`${c.de} ausblenden`, `Hide ${c.de}`) : t(`${c.de} wieder zeigen`, `Show ${c.de} again`)} title={c.active ? t("Ausblenden", "Hide") : t("Wieder zeigen", "Show again")} className={iconBtn}>
                          {c.active ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              ),
            )}
          </ul>
        )}
      </div>
    </AdminPage>
  );
}
