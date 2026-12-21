import { ChevronLeft, ExternalLink, Hash, Inbox, Lock, Mail, MessageSquareText, MessagesSquare, RotateCcw, Search, Send, Tags, ThumbsUp, Timer, Trash2, UserRound, Users } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Header, Spinner } from "@/components/shell";
import { PriorityBadge, StatusBadge, type Status } from "@/components/status-badge";
import { categoryLabel, useCategories } from "@/utils/categories";
import { ask } from "@/components/confirm";
import { ReplyBox, Thread, type Msg } from "@/components/thread";
import { api } from "@/utils/api";
import { useAuth, useMaybeUser } from "@/utils/auth";
import { longDate, shortDate } from "@/utils/date";
import { LANG, t } from "@/utils/i18n";
import { dueText, PRIORITIES, type NextDue, type Priority, type TicketSla } from "@/utils/sla";
import { cn } from "@/utils/tw";

// Support-Postfach (nur SUPPORT_ADMINS). Deutsch + Englisch wie der Rest der Seite (t()).

interface Row {
  id: string;
  number: number;
  subject: string;
  category: string;
  status: Status;
  source: "web" | "mail" | "discord";
  email: string;
  name: string;
  messages: number;
  preview: string | null;
  updatedAt: string;
  priority: Priority;
  /** nächste laufende Frist, null = keine (oder SLA aus) */
  due: NextDue | null;
}

interface Detail {
  ticket: {
    id: string;
    number: number;
    subject: string;
    category: string;
    status: Status;
    source: "web" | "mail" | "discord";
    email: string;
    name: string;
    createdAt: string;
    priority: Priority;
    sla: TicketSla | null;
    meta: { app?: string; build?: string; page?: string; lang?: string };
  };
  messages: Msg[];
}

type Filter = Status | "all";
const FILTERS: { id: Filter; label: () => string }[] = [
  { id: "open", label: () => t("Offen", "Open") },
  { id: "answered", label: () => t("Beantwortet", "Answered") },
  { id: "closed", label: () => t("Geschlossen", "Closed") },
  { id: "all", label: () => t("Alle", "All") },
];

interface Snippet {
  id: string;
  title: string;
  body: string;
}

/** Vorname für {name} in Textbausteinen (ohne Namen: leer, dann bleibt „Hallo ,“ nicht stehen) */
export function fillSnippet(body: string, name: string) {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return first ? body.replaceAll("{name}", first) : body.replace(/[ \t]*\{name\}/g, "");
}

/** Knopf „Textbaustein“ im Antwort-Feld: Liste aufklappen, Klick fügt den Text ein */
function SnippetMenu({ name, insert }: { name: string; insert: (s: string) => void }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Snippet[] | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const admin = useMaybeUser()?.admin;

  useEffect(() => {
    if (!open) return;
    api<Snippet[]>("/api/admin/bausteine").then(setList).catch((e: Error) => toast.error(e.message));
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="btn-outline flex items-center gap-1.5 rounded-md px-3 py-2 text-[15px] font-medium">
        <MessageSquareText className="size-4" /> {t("Baustein", "Snippet")}
      </button>
      {open && (
        <div className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 overflow-hidden rounded-xl border border-border bg-background shadow-lg sm:absolute sm:inset-x-auto sm:bottom-full sm:left-0 sm:mb-2 sm:w-80">
          {list === null ? (
            <Spinner />
          ) : list.length === 0 ? (
            <p className="p-4 text-[15px] text-muted-foreground">{t("Noch keine Textbausteine.", "No canned replies yet.")}</p>
          ) : (
            <ul className="max-h-72 overflow-y-auto py-1">
              {list.map((sn) => (
                <li key={sn.id}>
                  <button
                    type="button"
                    onClick={() => {
                      insert(fillSnippet(sn.body, name));
                      setOpen(false);
                    }}
                    className="block w-full px-4 py-2.5 text-left hover:bg-secondary"
                  >
                    <span className="block truncate font-semibold">{sn.title}</span>
                    <span className="line-clamp-1 text-sm text-muted-foreground">{sn.body}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {admin && (
            <Link to="/admin/bausteine" className="block border-t border-border px-4 py-2.5 text-[15px] font-medium text-blue underline underline-offset-2 hover:bg-secondary">
              {t("Bausteine verwalten", "Manage canned replies")}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

/** Kleine Leiste über der Liste. Einstellungen sieht nur, wer sie ändern darf (Admin). */
export function AdminTools() {
  const admin = useMaybeUser()?.admin;
  const link = "btn-outline flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium";
  return (
    <div className="flex flex-wrap gap-2">
      {admin && (
        <>
          <Link to="/admin/bausteine" className={link}>
            <MessageSquareText className="size-4" /> {t("Textbausteine", "Canned replies")}
          </Link>
          <Link to="/admin/kategorien" className={link}>
            <Tags className="size-4" /> {t("Kategorien", "Categories")}
          </Link>
          <Link to="/admin/sla" className={link}>
            <Timer className="size-4" /> {t("Fristen (SLA)", "Deadlines (SLA)")}
          </Link>
          <Link to="/admin/team" className={link}>
            <Users className="size-4" /> {t("Team", "Team")}
          </Link>
        </>
      )}
      <Link to="/admin/artikel" className={link}>
        <ThumbsUp className="size-4" /> {t("Artikel-Feedback", "Article feedback")}
      </Link>
    </div>
  );
}

/** eine Frist in Worten, z. B. „Erste Antwort bis 14:00“. Abgelaufen rot, letztes Viertel orange. */
function DueLine({ due }: { due: NextDue }) {
  const { text, tone } = dueText(due);
  return <span className={cn("text-sm tabular-nums", tone === "over" ? "font-semibold text-red" : tone === "soon" ? "font-semibold text-orange" : "text-muted-foreground")}>{text}</span>;
}

function List({ activeId, filter, setFilter, q, setQ, reloadKey }: { activeId?: string; filter: Filter; setFilter: (f: Filter) => void; q: string; setQ: (s: string) => void; reloadKey: number }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    let stop = false;
    const load = () =>
      api<{ tickets: Row[]; counts: Record<string, number> }>(`/api/admin/anfragen?status=${filter}&q=${encodeURIComponent(q)}`)
        .then((r) => {
          if (stop) return;
          setRows(r.tickets);
          setCounts(r.counts);
        })
        .catch((e: Error) => toast.error(e.message));
    const timer = setTimeout(load, q ? 250 : 0);
    const poll = setInterval(() => document.visibilityState === "visible" && void load(), 30_000);
    return () => {
      stop = true;
      clearTimeout(timer);
      clearInterval(poll);
    };
  }, [filter, q, reloadKey]);

  return (
    <div className="flex min-h-0 flex-col">
      <div className="space-y-2 border-b border-border p-3">
        <AdminTools />
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("Nummer, Betreff, Adresse", "Number, subject, address")}
            aria-label={t("Anfragen durchsuchen", "Search requests")}
            className="w-full rounded-xl border border-border bg-secondary py-2 pl-9 pr-3 text-[16px] outline-none focus:border-blue focus:bg-background"
          />
        </div>
        <div className="flex gap-1 overflow-x-auto" role="tablist">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn("shrink-0 rounded-md px-2.5 py-1.5 text-sm font-semibold", filter === f.id ? "bg-blue text-blue-foreground" : "text-muted-foreground hover:bg-secondary")}
            >
              {f.label()}
              {f.id !== "all" && counts[f.id] ? <span className="ml-1 opacity-80">{counts[f.id]}</span> : null}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {rows === null ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">
            <Inbox className="mx-auto size-8" />
            <p className="mt-2">{t("Nichts hier.", "Nothing here.")}</p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.id}>
                <Link to={`/admin/${r.id}`} className={cn("block px-4 py-3 hover:bg-secondary", activeId === r.id && "bg-secondary")}>
                  <span className="flex items-center gap-2">
                    {r.status === "open" && <span className="size-2.5 shrink-0 rounded-md bg-orange" aria-label={t("offen", "open")} />}
                    <span className="min-w-0 flex-1 truncate font-semibold">{r.name || r.email}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{shortDate(r.updatedAt)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[15px]">
                    <span className="text-muted-foreground tabular-nums">#{r.number}</span> {r.subject}
                  </span>
                  <span className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">
                    {r.source === "mail" && <Mail className="mr-1 inline size-3.5 align-[-2px]" />}
                    {r.source === "discord" && <Hash className="mr-1 inline size-3.5 align-[-2px]" aria-label="Discord" />}
                    {r.preview}
                  </span>
                  {(r.due || r.priority === "high" || r.priority === "urgent") && (
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <PriorityBadge priority={r.priority} />
                      {r.due && <DueLine due={r.due} />}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function TicketView({ id, onChanged }: { id: string; onChanged: () => void }) {
  const navigate = useNavigate();
  const categories = useCategories();
  const user = useMaybeUser();
  const canAnswer = user?.role === "admin" || user?.role === "agent";
  const [data, setData] = useState<Detail | null>(null);
  const [note, setNote] = useState(false);

  const load = useCallback(() => {
    api<Detail>(`/api/admin/anfragen/${id}`)
      .then((d) => {
        setData(d);
        document.title = `#${d.ticket.number} · ${t("Support-Postfach", "Support inbox")}`;
      })
      .catch((e: Error) => toast.error(e.message));
  }, [id]);

  useEffect(() => {
    setData(null);
    setNote(false);
    load();
  }, [load]);

  async function send(text: string, close = false) {
    try {
      const r = await api<{ notified: boolean }>(`/api/admin/anfragen/${id}/antworten`, { json: { body: text, note, close } });
      if (note) toast.success(t("Notiz gespeichert.", "Note saved."));
      else if (r.notified) toast.success(data?.ticket.source === "discord" ? t("In Discord gepostet.", "Posted in Discord.") : t(`Gesendet an ${data?.ticket.email}.`, `Sent to ${data?.ticket.email}.`));
      else
        toast.warning(
          data?.ticket.source === "discord"
            ? t("Gespeichert, aber nicht in Discord angekommen. Siehe Server-Log.", "Saved, but it did not reach Discord. See the server log.")
            : t("Gespeichert, aber die Mail ging nicht raus. Siehe Server-Log.", "Saved, but the mail was not sent. See the server log."),
        );
      load();
      onChanged();
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    }
  }

  // optimistisch (DESIGN.md Abschnitt 7): Status/Thema sofort, bei Fehler lädt der Stand vom Server neu
  async function patch(change: { status?: Status; category?: string; priority?: Priority }) {
    setData((d) => (d ? { ...d, ticket: { ...d.ticket, ...change } } : d));
    try {
      await api(`/api/admin/anfragen/${id}`, { method: "PATCH", json: change });
      load();
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
      load();
    }
  }

  async function remove() {
    const ok = await ask({
      title: t(`Anfrage #${data?.ticket.number} löschen?`, `Delete request #${data?.ticket.number}?`),
      text: t("Sie wird ganz gelöscht (z. B. Spam). Das geht nicht rückgängig.", "It will be deleted completely (e.g. spam). This cannot be undone."),
      confirmLabel: t("Endgültig löschen", "Delete for good"),
      cancelLabel: t("Abbrechen", "Cancel"),
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/admin/anfragen/${id}`, { method: "DELETE" });
      toast.success(t("Gelöscht.", "Deleted."));
      onChanged();
      navigate("/admin", { replace: true });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  if (!data) return <Spinner />;
  const tk = data.ticket;
  const meta = [tk.meta.app && `App: ${tk.meta.app}`, tk.meta.build && `Build: ${tk.meta.build}`, tk.meta.lang && tk.meta.lang !== LANG && t(`Sprache: ${tk.meta.lang === "en" ? "Englisch" : "Deutsch"}`, `Language: ${tk.meta.lang === "en" ? "English" : "German"}`)].filter(Boolean);

  return (
    <div className="w-full px-4 py-4 sm:px-6 lg:px-8">
      <Link to="/admin" className="-ml-1 mb-2 inline-flex items-center gap-0.5 rounded-md px-1 py-0.5 text-[15px] font-medium text-blue hover:bg-secondary lg:hidden">
        <ChevronLeft className="size-4" /> {t("Postfach", "Inbox")}
      </Link>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
        <h1 className="min-w-0 flex-1 basis-60 text-2xl font-bold leading-tight tracking-tight">{tk.subject}</h1>
        <StatusBadge status={tk.status} admin className="mt-1.5" />
      </div>
      <p className="mt-1 text-sm text-muted-foreground">#{tk.number} · {longDate(tk.createdAt)} · {tk.source === "mail" ? t("per Mail", "by email") : tk.source === "discord" ? t("aus Discord", "from Discord") : t("über die Seite", "via the website")}</p>

      <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl bg-secondary p-4 text-[15px] sm:grid-cols-2">
        <div className="flex min-w-0 items-start gap-2">
          <UserRound className="mt-0.5 size-4 shrink-0" />
          <div className="min-w-0">
            <p className="truncate font-semibold">{tk.name || t("Ohne Namen", "No name")}</p>
            {tk.source === "discord" ? (
              <p className="text-sm text-muted-foreground">{t("Antwort geht in den Discord-Thread", "Answer goes to the Discord thread")}</p>
            ) : (
              <>
                <a href={`mailto:${tk.email}`} className="block truncate text-blue hover:underline">{tk.email}</a>
                <p className="text-sm text-muted-foreground">{t("Antwort geht per Mail", "Answer goes by email")}</p>
              </>
            )}
          </div>
        </div>
        <div className="min-w-0 space-y-2">
          <label className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-sm text-muted-foreground">{t("Thema", "Topic")}</span>
            <select value={tk.category} disabled={!canAnswer} onChange={(e) => void patch({ category: e.target.value })} className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2 py-1.5">
              {categories.filter((c) => c.active || c.id === tk.category).map((c) => <option key={c.id} value={c.id}>{categoryLabel(categories, c.id)}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-sm text-muted-foreground">Status</span>
            <select value={tk.status} disabled={!canAnswer} onChange={(e) => void patch({ status: e.target.value as Status })} className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2 py-1.5">
              <option value="open">{t("Offen", "Open")}</option>
              <option value="answered">{t("Beantwortet", "Answered")}</option>
              <option value="closed">{t("Geschlossen", "Closed")}</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-sm text-muted-foreground">{t("Priorität", "Priority")}</span>
            <select value={tk.priority} disabled={!canAnswer} onChange={(e) => void patch({ priority: e.target.value as Priority })} className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2 py-1.5">
              {PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.name()}</option>)}
            </select>
          </label>
        </div>
        {tk.sla && (tk.sla.first || tk.sla.resolve) && (
          <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-border pt-3 sm:col-span-2">
            {tk.sla.first && <DueLine due={{ kind: "first", ...tk.sla.first }} />}
            {tk.sla.resolve && <DueLine due={{ kind: "resolve", ...tk.sla.resolve }} />}
          </div>
        )}
        {(meta.length > 0 || tk.meta.page) && (
          <p className="text-sm text-muted-foreground sm:col-span-2">
            {meta.join(" · ")}
            {tk.meta.page && <> · {t("Seite", "Page")}: <span className="break-all">{tk.meta.page}</span></>}
          </p>
        )}
      </div>

      <div className="mt-6">
        <Thread messages={data.messages} admin customerName={tk.name || tk.email} />
      </div>

      {canAnswer ? (
        <>
          <div className="mt-6">
            <ReplyBox onSend={(text) => send(text)} placeholder={note ? t("Interne Notiz (sieht nur der Support) …", "Internal note (only support sees it) …") : t("Antwort an die Person …", "Answer to the person …")} sendLabel={note ? t("Notiz speichern", "Save note") : t("Senden", "Send")}>
              {(text, clear, busy, setBusy, insert) => (
                <>
                  <button
                    type="button"
                    onClick={() => setNote((n) => !n)}
                    aria-pressed={note}
                    className={cn("flex items-center gap-1.5 rounded-md px-3 py-2 text-[15px] font-medium", note ? "border border-transparent bg-orange text-background" : "btn-outline")}
                  >
                    <Lock className="size-4" /> {t("Notiz", "Note")}
                  </button>
                  <div className="mr-auto">
                    <SnippetMenu name={tk.name} insert={insert} />
                  </div>
                  {!note && (
                    <button
                      type="button"
                      disabled={!text.trim() || busy}
                      onClick={async () => {
                        setBusy(true);
                        if (await send(text, true)) clear();
                        setBusy(false);
                      }}
                      className="flex items-center gap-1.5 btn-secondary rounded-md px-4 py-2 font-semibold disabled:opacity-50"
                    >
                      <Send className="size-4" /> {t("Senden & schließen", "Send & close")}
                    </button>
                  )}
                </>
              )}
            </ReplyBox>
            <p className="mt-2 px-1 text-sm text-muted-foreground">
              {note
                ? t("Notizen gehen nicht raus.", "Notes are never sent.")
                : tk.source === "discord"
                  ? t("Geht in den privaten Discord-Thread. Antworten dort landen wieder hier.", "Goes to the private Discord thread. Answers there land here again.")
                  : t(`Geht als Mail an ${tk.email}. Antworten darauf landen wieder hier.`, `Goes by email to ${tk.email}. Replies land here again.`)}
            </p>
          </div>

          <div className="mt-8 flex flex-wrap gap-2 border-t border-border pt-4">
            {tk.status === "closed" ? (
              <button type="button" onClick={() => void patch({ status: "open" })} className="flex items-center gap-1.5 btn-secondary rounded-md px-3 py-2 font-medium">
                <RotateCcw className="size-4" /> {t("Wieder öffnen", "Reopen")}
              </button>
            ) : (
              <button type="button" onClick={() => void patch({ status: "closed" })} className="flex items-center gap-1.5 btn-secondary rounded-md px-3 py-2 font-medium">
                {t("Schließen ohne Antwort", "Close without answer")}
              </button>
            )}
            {user?.admin && (
              <button type="button" onClick={() => void remove()} className="ml-auto flex items-center gap-1.5 btn-danger rounded-md px-3 py-2 font-medium">
                <Trash2 className="size-4" /> {t("Löschen (Spam)", "Delete (spam)")}
              </button>
            )}
          </div>
        </>
      ) : (
        <p className="mt-6 rounded-xl border border-border p-4 text-[15px] text-muted-foreground">{t("Du kannst Anfragen ansehen, aber nicht beantworten.", "You can view requests but not answer them.")}</p>
      )}
    </div>
  );
}

export default function Admin() {
  const { id } = useParams();
  const { state } = useAuth();
  const [filter, setFilter] = useState<Filter>("open");
  const [q, setQ] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    if (!id) document.title = t("Support-Postfach", "Support inbox");
  }, [id]);

  if (state.status === "loading") return <Spinner />;
  if (state.status !== "in" || !state.user.team) {
    return (
      <div className="flex min-h-full flex-col">
        <Header />
        <p className="p-10 text-center text-lg font-semibold">{t("Nur für den Support.", "Support team only.")} <Link to="/anmelden" className="text-blue underline underline-offset-4">{t("Anmelden", "Sign in")}</Link></p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <Header />
      <div className="flex min-h-0 w-full flex-1">
        <aside className={cn("min-h-0 w-full border-border lg:flex lg:w-[22rem] lg:shrink-0 lg:flex-col lg:border-x", id ? "hidden" : "flex flex-col")}>
          <List activeId={id} filter={filter} setFilter={setFilter} q={q} setQ={setQ} reloadKey={reloadKey} />
        </aside>
        <section className={cn("min-h-0 min-w-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)] lg:border-r lg:border-border", !id && "hidden lg:block")}>
          {id ? (
            <TicketView key={id} id={id} onChanged={() => setReloadKey((k) => k + 1)} />
          ) : (
            <div className="grid h-full place-items-center p-10 text-muted-foreground">
              <p>{t("Anfrage links auswählen.", "Pick a request on the left.")}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
