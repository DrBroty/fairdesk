import { ArrowRight, Check, ChevronLeft, Hash, Lock, Mail, MessageSquareText, RotateCcw, Search, Trash2, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ask } from "@/components/confirm";
import { Desk } from "@/components/desk";
import { PriorityBadge } from "@/components/priority-badge";
import { Spinner } from "@/components/shell";
import { ReplyBox, systemText, Thread, type Msg } from "@/components/thread";
import { TurnBar, TurnMark, type Status } from "@/components/turn";
import { api, type ApiError } from "@/utils/api";
import { useMaybeUser } from "@/utils/auth";
import { categoryLabel, useCategories } from "@/utils/categories";
import { longDate, shortDate } from "@/utils/date";
import { LANG, t } from "@/utils/i18n";
import { dueText, PRIORITIES, type NextDue, type Priority, type TicketSla } from "@/utils/sla";
import { cn } from "@/utils/tw";

// Support inbox (team only). Queue on the left, the conversation in the middle, facts about the request on the right.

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
  /** next running deadline, null = none (or SLA off) */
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
// Named by whose turn it is, like the rest of the app
const FILTERS: { id: Filter; label: () => string; long: () => string }[] = [
  { id: "open", label: () => t("Wir", "Us"), long: () => t("Wir sind dran", "Our turn") },
  { id: "answered", label: () => t("Nutzer", "Them"), long: () => t("Nutzer sind dran", "Their turn") },
  { id: "closed", label: () => t("Erledigt", "Done"), long: () => t("Erledigt", "Done") },
  { id: "all", label: () => t("Alle", "All"), long: () => t("Alle Anfragen", "All requests") },
];
const EMPTY: Record<Filter, () => string> = {
  open: () => t("Alles beantwortet. Gerade wartet niemand auf euch.", "Everything is answered. Nobody is waiting for you."),
  answered: () => t("Hier stehen Anfragen, bei denen ihr auf die Person wartet.", "Requests where you wait for the person show up here."),
  closed: () => t("Noch keine erledigten Anfragen.", "No finished requests yet."),
  all: () => t("Noch keine Anfragen.", "No requests yet."),
};

interface Snippet {
  id: string;
  title: string;
  body: string;
}

/** first name for {name} in canned replies (without a name: empty, so no "Hi ," is left over) */
export function fillSnippet(body: string, name: string) {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return first ? body.replaceAll("{name}", first) : body.replace(/[ \t]*\{name\}/g, "");
}

/** "Snippet" button in the answer box: opens a list, a click inserts the text */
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
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="btn-outline flex h-11 items-center gap-2 rounded-md px-3.5 font-semibold">
        <MessageSquareText className="size-4" /> {t("Baustein", "Snippet")}
      </button>
      {open && (
        <div className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 overflow-hidden rounded-xl border-2 border-foreground bg-background sm:absolute sm:inset-x-auto sm:bottom-full sm:left-0 sm:mb-2 sm:w-80">
          {list === null ? (
            <Spinner />
          ) : list.length === 0 ? (
            <p className="p-4 text-[15px] text-muted-foreground">{t("Noch keine Textbausteine.", "No canned replies yet.")} {!admin && t("Admins können welche anlegen.", "Admins can create some.")}</p>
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
            <Link to="/admin/bausteine" className="block border-t border-border px-4 py-2.5 text-[15px] font-medium text-support underline underline-offset-2 hover:bg-secondary">
              {t("Bausteine verwalten", "Manage canned replies")}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

/** a deadline in words, e.g. "First answer by 14:00". Overdue red, last quarter orange. */
function DueLine({ due }: { due: NextDue }) {
  const { text, tone } = dueText(due);
  return <span className={cn("text-[15px] tabular-nums", tone === "over" ? "font-semibold text-red" : tone === "soon" ? "font-semibold text-orange" : "text-muted-foreground")}>{text}</span>;
}

function List({ activeId, filter, setFilter, q, setQ, rows, counts }: { activeId?: string; filter: Filter; setFilter: (f: Filter) => void; q: string; setQ: (s: string) => void; rows: Row[] | null; counts: Record<string, number> }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-3 p-4">
        <h1 className="flex items-baseline justify-between gap-3 text-3xl font-extrabold tracking-tight">
          {FILTERS.find((f) => f.id === filter)!.long()}
          {(q || filter !== "all") && <span className="tabular-nums">{q ? (rows?.length ?? "") : (counts[filter] ?? 0)}</span>}
        </h1>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4.5 -translate-y-1/2" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("Nummer, Betreff, Adresse", "Number, subject, address")}
            aria-label={t("Anfragen durchsuchen", "Search requests")}
            className="field pl-11!"
          />
        </div>
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-secondary p-1" role="group" aria-label={t("Wer ist dran?", "Whose turn is it?")}>
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              aria-label={f.long()}
              onClick={() => setFilter(f.id)}
              className={cn("no-touch-grow h-11 rounded-lg px-1 text-[15px] font-semibold", filter === f.id ? "bg-support text-support-foreground" : "hover:bg-fill")}
            >
              {f.label()}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto border-t border-border">
        {rows === null ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <div className="p-6">
            <p className="text-lg text-muted-foreground">{q ? t(`Nichts gefunden zu „${q}“.`, `Nothing found for “${q}”.`) : EMPTY[filter]()}</p>
            {q && filter !== "all" && (
              <button type="button" onClick={() => setFilter("all")} className="btn-outline mt-4 flex h-11 items-center gap-2 rounded-md px-4 font-semibold">
                <Search className="size-4" /> {t("In allen Anfragen suchen", "Search all requests")}
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.id}>
                <Link to={`/admin/${r.id}`} aria-current={activeId === r.id ? "true" : undefined} className={cn("block px-4 py-3.5 hover:bg-secondary focus-visible:-outline-offset-4", activeId === r.id && "bg-user-soft hover:bg-user-soft")}>
                  <span className="flex items-baseline gap-2">
                    <span className="line-clamp-2 min-w-0 flex-1 text-[17px] font-bold leading-snug">{r.subject}</span>
                    <PriorityBadge priority={r.priority} />
                  </span>
                  <span className="mt-1 flex items-baseline gap-2 text-[15px]">
                    <span className="min-w-0 flex-1 truncate">
                      {r.source === "mail" && <Mail className="mr-1 inline size-4 align-[-3px]" aria-label={t("per Mail", "by email")} />}
                      {r.source === "discord" && <Hash className="mr-1 inline size-4 align-[-3px]" aria-label="Discord" />}
                      {r.name || r.email}
                    </span>
                    <span className="shrink-0 text-sm tabular-nums text-muted-foreground">#{r.number}, {shortDate(r.updatedAt)}</span>
                  </span>
                  <span className="mt-1 line-clamp-1 text-[15px] text-muted-foreground">{systemText(r.preview ?? "")}</span>
                  {(filter === "all" || r.due) && (
                    <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                      {filter === "all" && <TurnMark status={r.status} team />}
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

type Change = { status?: Status; category?: string; priority?: Priority };

/** Facts and settings of a request: right column on wide screens, foldable above the history otherwise */
function Facts({ tk, canAnswer, admin, patch, remove }: { tk: Detail["ticket"]; canAnswer: boolean; admin: boolean; patch: (c: Change) => void; remove: () => void }) {
  const categories = useCategories();
  const name = "text-[15px] text-muted-foreground";
  const rows = [
    // without the right to change them these are plain facts, not fields
    [t("Priorität", "Priority"), canAnswer ? "" : PRIORITIES.find((p) => p.id === tk.priority)!.name()],
    [t("Thema", "Topic"), canAnswer ? "" : categoryLabel(categories, tk.category)],
    [t("Eingang", "Received"), `${longDate(tk.createdAt)}, ${tk.source === "mail" ? t("per Mail", "by email") : tk.source === "discord" ? t("aus Discord", "from Discord") : t("über die Seite", "via the website")}`],
    [t("Sprache", "Language"), tk.meta.lang === "en" ? t("Englisch", "English") : tk.meta.lang === "de" ? t("Deutsch", "German") : ""],
    ["App", [tk.meta.app, tk.meta.build].filter(Boolean).join(", ")],
    [t("Seite", "Page"), tk.meta.page ?? ""],
  ].filter(([, v]) => v);
  return (
    <div className="space-y-6">
      <div className="rounded-2xl rounded-bl-[0.25rem] bg-user-soft p-4">
        <p className="break-words text-lg font-bold">{tk.name || t("Ohne Namen", "No name")}</p>
        {tk.source === "discord" ? (
          <p className="text-[15px]">{t("Schreibt über Discord", "Writes via Discord")}</p>
        ) : (
          <a href={`mailto:${tk.email}`} className="block break-all text-[15px] underline underline-offset-4">{tk.email}</a>
        )}
      </div>
      {tk.sla && (tk.sla.first || tk.sla.resolve) && (
        <div className="flex flex-col gap-1">
          {tk.sla.first && <DueLine due={{ kind: "first", ...tk.sla.first }} />}
          {tk.sla.resolve && <DueLine due={{ kind: "resolve", ...tk.sla.resolve }} />}
        </div>
      )}
      {canAnswer && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
          <label className="block">
            <span className={name}>{t("Priorität", "Priority")}</span>
            <select value={tk.priority} onChange={(e) => patch({ priority: e.target.value as Priority })} className="field mt-1 h-11 py-0! font-semibold">
              {PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.name()}</option>)}
            </select>
          </label>
          <label className="block">
            <span className={name}>{t("Thema", "Topic")}</span>
            <select value={tk.category} onChange={(e) => patch({ category: e.target.value })} className="field mt-1 h-11 py-0! font-semibold">
              {categories.filter((c) => c.active || c.id === tk.category).map((c) => <option key={c.id} value={c.id}>{categoryLabel(categories, c.id)}</option>)}
            </select>
          </label>
        </div>
      )}
      <dl className="space-y-2 text-[15px]">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="break-words">{v}</dd>
          </div>
        ))}
      </dl>
      {canAnswer && (
        <div className="flex flex-wrap gap-2 border-t border-border pt-5">
          {tk.status === "closed" ? (
            <button type="button" onClick={() => patch({ status: "open" })} className="btn-outline flex h-11 items-center gap-2 rounded-md px-4 font-semibold">
              <RotateCcw className="size-4" /> {t("Wieder öffnen", "Reopen")}
            </button>
          ) : (
            <>
              <button type="button" onClick={() => patch({ status: "closed" })} className="btn-outline flex h-11 items-center gap-2 rounded-md px-4 font-semibold">
                <Check className="size-4" strokeWidth={3} /> {t("Ohne Antwort erledigen", "Finish without answer")}
              </button>
              {tk.status === "answered" && (
                <button type="button" onClick={() => patch({ status: "open" })} className="btn-outline flex h-11 items-center gap-2 rounded-md px-4 font-semibold">
                  <RotateCcw className="size-4" /> {t("Wir sind doch dran", "It's our turn after all")}
                </button>
              )}
            </>
          )}
          {admin && (
            <button type="button" onClick={remove} className="btn-danger flex h-11 items-center gap-2 rounded-md px-4 font-semibold">
              <Trash2 className="size-4" /> {t("Löschen (Spam)", "Delete (spam)")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function TicketView({ id, nextId, onChanged }: { id: string; nextId: string | null; onChanged: () => void }) {
  const navigate = useNavigate();
  const user = useMaybeUser();
  const canAnswer = user?.role === "admin" || user?.role === "agent";
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState(false);
  /** look at the request the way the person sees it */
  const [theirs, setTheirs] = useState(false);
  const history = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    api<Detail>(`/api/admin/anfragen/${id}`)
      .then((d) => {
        setData(d);
        setError(null);
        document.title = `#${d.ticket.number} · ${t("Support-Postfach", "Support inbox")}`;
      })
      .catch((e: ApiError) => {
        // gone (deleted meanwhile). Anything else is temporary, the next check in 30 s tries again.
        if (e.status === 404) setData(null);
        setError(e.message);
      });
  }, [id]);

  useEffect(() => {
    load();
    const timer = setInterval(() => document.visibilityState === "visible" && load(), 30_000);
    return () => clearInterval(timer);
  }, [load]);

  // PC: the history scrolls on its own, start at the newest message
  const count = data?.messages.length ?? 0;
  useEffect(() => {
    const el = history.current;
    if (el && count) el.scrollTop = el.scrollHeight;
  }, [count, theirs]);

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

  // optimistic: the change shows right away, on an error the state from the server comes back
  async function patch(change: Change) {
    setData((d) => (d ? { ...d, ticket: { ...d.ticket, ...change } } : d));
    try {
      await api(`/api/admin/anfragen/${id}`, { method: "PATCH", json: change });
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    }
    load();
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

  if (!data)
    return error ? (
      <div className="p-6 sm:p-10" role="alert">
        <p className="flex items-start gap-2.5 text-xl font-bold"><TriangleAlert className="mt-1 size-5 shrink-0 text-orange" /> {error}</p>
        <Link to="/admin" className="btn-outline mt-5 inline-flex h-11 items-center rounded-md px-4 font-semibold">{t("Zur Liste", "Back to the list")}</Link>
      </div>
    ) : (
      <Spinner />
    );
  const tk = data.ticket;
  const person = tk.name.trim().split(/\s+/)[0] || t("Die Person", "The person");
  const facts = <Facts tk={tk} canAnswer={canAnswer} admin={!!user?.admin} patch={(c) => void patch(c)} remove={() => void remove()} />;
  const seg = (on: boolean, active: string) => cn("no-touch-grow h-10 rounded-lg px-1.5 text-[13px] font-semibold min-[360px]:px-2.5 min-[360px]:text-[15px] sm:px-3.5", on ? active : "hover:bg-fill");

  return (
    <div className="flex min-h-full lg:h-full">
      <div className="flex min-w-0 flex-1 flex-col lg:h-full">
        <div className="px-4 pt-3 sm:px-6 lg:pt-5">
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/admin" className="btn-outline flex h-11 items-center gap-1 rounded-md px-2.5 font-semibold sm:pr-3.5 lg:hidden" aria-label={t("Zur Liste", "Back to the list")}><ChevronLeft className="size-5" /> <span className="hidden sm:inline">{t("Liste", "List")}</span></Link>
            <div className="flex rounded-xl bg-secondary p-1 min-[360px]:gap-1" role="group" aria-label={t("Ansicht", "View")}>
              <button type="button" aria-pressed={theirs} onClick={() => setTheirs(true)} className={seg(theirs, "bg-user text-user-foreground")}>{t("Nutzer-Sicht", "Their view")}</button>
              <button type="button" aria-pressed={!theirs} onClick={() => setTheirs(false)} className={seg(!theirs, "bg-support text-support-foreground")}>{t("Unsere Sicht", "Our view")}</button>
            </div>
            {nextId && (
              <Link to={`/admin/${nextId}`} title={t("Taste J", "Key J")} aria-label={t("Nächste Anfrage", "Next request")} className="btn-outline ml-auto flex h-11 items-center gap-2 rounded-md px-2.5 font-semibold sm:px-3.5">
                <span className="hidden min-[430px]:inline">{t("Nächste", "Next")}</span> <ArrowRight className="size-4.5" />
              </Link>
            )}
          </div>
          <h1 className="mt-4 break-words text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">
            {tk.subject} <span className="whitespace-nowrap font-normal tabular-nums text-muted-foreground">#{tk.number}</span>
          </h1>
          <div className="mt-3"><TurnBar status={tk.status} person={person} team={!theirs} /></div>
          {/* phones and tablets: urgent things must not hide in the folded details */}
          {!theirs && (tk.priority === "urgent" || tk.priority === "high" || tk.sla?.first || tk.sla?.resolve) && (
            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 xl:hidden">
              <PriorityBadge priority={tk.priority} />
              {tk.sla?.first && <DueLine due={{ kind: "first", ...tk.sla.first }} />}
              {tk.sla?.resolve && <DueLine due={{ kind: "resolve", ...tk.sla.resolve }} />}
            </p>
          )}
          {!theirs && (
            <details className="group mt-3 rounded-xl border border-border xl:hidden">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 font-semibold [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 truncate">{tk.name || tk.email || t("Angaben", "Details")}</span>
                <span className="shrink-0 underline underline-offset-4 group-open:hidden">{t("Angaben und Priorität", "Details and priority")}</span>
                <span className="hidden shrink-0 underline underline-offset-4 group-open:inline">{t("Zuklappen", "Fold")}</span>
              </summary>
              <div className="border-t border-border p-4">{facts}</div>
            </details>
          )}
        </div>

        <div ref={history} className="px-4 py-6 sm:px-6 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          <div className="mx-auto max-w-[56rem]">
            {theirs && <p className="mb-6 font-semibold">{t(`So sieht ${tk.name.trim() ? person : "die Person"} die Anfrage. Notizen und Namen vom Team fehlen dort.`, `This is how ${tk.name.trim() ? person : "the person"} sees the request. Notes and team names are not shown there.`)}</p>}
            <Thread messages={theirs ? data.messages.filter((m) => m.author !== "note") : data.messages} team={!theirs} personName={tk.name || tk.email} />
          </div>
        </div>

        {!theirs && (
          <div className="px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-6">
            <div className="mx-auto max-w-[56rem]">
              {canAnswer ? (
                <>
                  <ReplyBox
                    draftKey={`team:${id}`}
                    tone={note ? "note" : "support"}
                    onSend={(text) => send(text)}
                    placeholder={note ? t("Notiz fürs Team …", "Note for the team …") : t(`Antwort an ${tk.name || tk.email || "die Person"} …`, `Answer to ${tk.name || tk.email || "the person"} …`)}
                    sendLabel={note ? t("Notiz speichern", "Save note") : t("Senden", "Send")}
                    tools={({ insert }) => (
                      <>
                        <button type="button" onClick={() => setNote((n) => !n)} aria-pressed={note} className={cn("flex h-11 items-center gap-2 rounded-md px-3.5 font-semibold", note ? "border border-orange bg-orange text-background" : "btn-outline")}>
                          <Lock className="size-4" /> {t("Notiz", "Note")}
                        </button>
                        <SnippetMenu name={tk.name} insert={insert} />
                      </>
                    )}
                    extra={({ text, busy, sendWith }) =>
                      !note && (
                        <button type="button" disabled={!text.trim() || busy} onClick={() => void sendWith((x) => send(x, true))} className="btn-outline flex h-11 items-center gap-2 rounded-md px-4 font-semibold disabled:opacity-50">
                          <Check className="size-4" strokeWidth={3} /> {t("Senden und erledigen", "Send and finish")}
                        </button>
                      )
                    }
                  />
                  <p className="mt-2 px-1 text-sm text-muted-foreground">
                    {note
                      ? t("Bleibt im Team, geht nicht raus.", "Stays in the team, is never sent.")
                      : tk.source === "discord"
                        ? t("Geht in den privaten Discord-Thread.", "Goes to the private Discord thread.")
                        : t(`Geht als Mail an ${tk.email}.`, `Goes by email to ${tk.email}.`)}
                  </p>
                </>
              ) : (
                <p className="rounded-xl bg-secondary p-4">{t("Du kannst Anfragen ansehen, aber nicht beantworten.", "You can view requests but not answer them.")}</p>
              )}
            </div>
          </div>
        )}
      </div>
      {!theirs && <aside className="hidden w-80 shrink-0 overflow-y-auto border-l border-border p-5 xl:block">{facts}</aside>}
    </div>
  );
}

/** Nothing selected (PC): how many wait, and the way to the first one */
function Start({ first, waiting, canAnswer }: { first: string | null; waiting: number; canAnswer: boolean }) {
  const key = "rounded-md border border-control-border px-2 py-0.5 font-bold";
  return (
    <div className="grid h-full place-items-center p-8">
      <div className="w-full max-w-lg">
        <p className="text-6xl font-extrabold leading-[0.95] tracking-[-0.04em]">
          {waiting === 0 ? t("Niemand wartet", "Nobody is waiting") : waiting === 1 ? t("1 Person wartet auf euch", "1 person is waiting") : t(`${waiting} Personen warten auf euch`, `${waiting} people are waiting`)}
        </p>
        {first && (
          <Link to={`/admin/${first}`} className="btn-tactile btn-action mt-8 inline-flex h-13 items-center gap-2.5 rounded-md px-6 text-lg font-bold">
            {t("Mit der obersten anfangen", "Start with the top one")} <ArrowRight className="size-5" />
          </Link>
        )}
        <p className="mt-10 leading-loose text-muted-foreground">
          <kbd className={key}>J</kbd> {t("nächste", "next")}, <kbd className={key}>K</kbd> {t("vorige", "previous")}
          {canAnswer && <>, <kbd className={key}>R</kbd> {t("antworten", "reply")}, <kbd className={key}>{t("Strg", "Ctrl")} + Enter</kbd> {t("senden", "send")}</>}
        </p>
      </div>
    </div>
  );
}

function Workspace() {
  const { id } = useParams();
  const navigate = useNavigate();
  const user = useMaybeUser();
  const [filter, setFilter] = useState<Filter>("open");
  const [q, setQ] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!id) document.title = t("Support-Postfach", "Support inbox");
  }, [id]);

  useEffect(() => {
    let stop = false;
    const load = () =>
      api<{ tickets: Row[]; counts: Record<string, number> }>(`/api/admin/anfragen?status=${filter}&q=${encodeURIComponent(q)}`)
        .then((r) => {
          if (stop) return;
          setRows(r.tickets);
          setCounts(r.counts);
        });
    // only the first load reports an error, the repeated check stays quiet and tries again
    const timer = setTimeout(() => load().catch((e: Error) => !stop && toast.error(e.message)), q ? 250 : 0);
    const poll = setInterval(() => document.visibilityState === "visible" && void load().catch(() => {}), 30_000);
    return () => {
      stop = true;
      clearTimeout(timer);
      clearInterval(poll);
    };
  }, [filter, q, reloadKey]);

  // A finished request leaves the list, then "next" is the top one
  const ids = (rows ?? []).map((r) => r.id);
  const at = id ? ids.indexOf(id) : -1;
  const next = ids[at + 1] ?? null;
  const prev = at > 0 ? ids[at - 1]! : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || el.closest("input, textarea, select, [role=alertdialog]") || document.querySelector("[role=alertdialog]")) return;
      const k = e.key.toLowerCase();
      if (k === "j" && next) navigate(`/admin/${next}`);
      else if (k === "k" && prev) navigate(`/admin/${prev}`);
      else if (k === "r") {
        const reply = document.getElementById("reply");
        if (!reply) return;
        e.preventDefault();
        reply.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [next, prev, navigate]);

  return (
    <div className="flex min-h-0 w-full flex-1">
      <section aria-label={t("Anfragen", "Requests")} className={cn("min-h-0 w-full flex-col lg:flex lg:w-[23rem] lg:shrink-0 lg:border-r lg:border-border", id ? "hidden" : "flex")}>
        <List activeId={id} filter={filter} setFilter={(f) => { setRows(null); setFilter(f); }} q={q} setQ={setQ} rows={rows} counts={counts} />
      </section>
      <main className={cn("min-h-0 min-w-0 flex-1 overflow-y-auto lg:overflow-hidden", !id && "hidden lg:block")}>
        {id ? <TicketView key={id} id={id} nextId={next} onChanged={() => setReloadKey((k) => k + 1)} /> : rows && <Start first={rows.find((r) => r.status === "open")?.id ?? null} waiting={counts.open ?? 0} canAnswer={user?.role !== "viewer"} />}
      </main>
    </div>
  );
}

export default function Admin() {
  return (
    <Desk fill>
      <Workspace />
    </Desk>
  );
}
