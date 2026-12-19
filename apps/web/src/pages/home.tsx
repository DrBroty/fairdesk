import { Activity, ArrowRight, BookOpen, ChevronRight, Inbox, MessageSquarePlus, Search, Wrench, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Shell, useConfig } from "@/components/shell";
import { api } from "@/utils/api";
import { LANG, t } from "@/utils/i18n";
import { localTickets } from "@/utils/local-tickets";

export interface ArticleMeta {
  slug: string;
  title: string;
  description: string;
  group: string;
  order: number;
}

interface Hit {
  slug: string;
  title: string;
  anchor: string | null;
  heading: string;
  snippet: string;
}

let listCache: ArticleMeta[] | null = null;
export function useArticles() {
  const [list, setList] = useState<ArticleMeta[] | null>(listCache);
  useEffect(() => {
    if (listCache) return;
    api<ArticleMeta[]>(`/api/artikel?lang=${LANG}`)
      .then((l) => {
        listCache = l;
        setList(l);
      })
      .catch(() => setList([]));
  }, []);
  return list;
}

export const hitHref = (h: { slug: string; anchor: string | null }) => `/artikel/${h.slug}${h.anchor ? `#${h.anchor}` : ""}`;

/** Suche über alle Artikel, Ergebnisse direkt beim Tippen */
export function useSearch(query: string) {
  const [hits, setHits] = useState<Hit[] | null>(null);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits(null);
      return;
    }
    let stop = false;
    const timer = setTimeout(() => {
      api<Hit[]>(`/api/suche?lang=${LANG}&q=${encodeURIComponent(q)}`)
        .then((h) => !stop && setHits(h))
        .catch(() => !stop && setHits([]));
    }, 180);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [query]);
  return hits;
}

export function HitList({ hits, onPick }: { hits: Hit[]; onPick?: () => void }) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-background">
      {hits.map((h) => (
        <li key={`${h.slug}#${h.anchor}`}>
          <Link to={hitHref(h)} onClick={onPick} className="flex items-start gap-3 px-4 py-3 hover:bg-secondary">
            <BookOpen className="mt-0.5 size-4.5 shrink-0 text-blue" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">
                {h.title}
                {h.heading && <span className="font-normal text-muted-foreground"> › {h.heading}</span>}
              </span>
              <span className="mt-0.5 line-clamp-2 block text-sm text-muted-foreground">{h.snippet}</span>
            </span>
            <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ActionCard({ to, href, icon, title, text }: { to?: string; href?: string; icon: React.ReactNode; title: string; text: string }) {
  const inner = (
    <>
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue text-blue-foreground">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-muted-foreground">{text}</span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
    </>
  );
  const cls = "flex items-center gap-3 rounded-xl border border-border bg-background p-4 transition hover:bg-secondary active:scale-[0.99]";
  return to ? (
    <Link to={to} className={cls}>{inner}</Link>
  ) : (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>{inner}</a>
  );
}

export default function Home() {
  const config = useConfig();
  const articles = useArticles();
  const [query, setQuery] = useState("");
  const hits = useSearch(query);
  const input = useRef<HTMLInputElement>(null);
  const hasLocal = localTickets().length > 0;

  const name = config?.productName ?? "";
  useEffect(() => {
    if (name) document.title = `Support · ${name}`;
  }, [name]);

  const groups = [
    { id: "hilfe", title: name ? t(`Hilfe zu ${name}`, `Help for ${name}`) : t("Hilfe", "Help"), icon: <BookOpen className="size-4.5" /> },
  ];

  return (
    <Shell>
      <section className="pb-2 pt-4 text-center sm:pt-10">
        <h1 className="text-[2rem] font-bold leading-tight tracking-tight sm:text-5xl">{t("Wie können wir helfen?", "How can we help?")}</h1>
        <p className="mt-3 text-[17px] text-muted-foreground">{t("Durchsuche die Hilfe oder melde dich bei uns.", "Search the help or get in touch.")}</p>
        <div className="relative mx-auto mt-6 max-w-3xl">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
          <input
            ref={input}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("z. B. Passwort vergessen, Einladung, iPhone", "e.g. forgot password, invitation, iPhone")}
            aria-label={t("Hilfe durchsuchen", "Search help")}
            enterKeyHint="search"
            className="w-full rounded-xl border border-border bg-secondary py-3.5 pl-12 pr-11 text-[17px] outline-none transition focus:border-blue focus:bg-background [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                input.current?.focus();
              }}
              aria-label={t("Suche leeren", "Clear search")}
              className="absolute right-2.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-fill"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      </section>

      {hits !== null && (
        <section className="mx-auto mt-4 max-w-3xl" aria-live="polite">
          {hits.length ? (
            <HitList hits={hits} />
          ) : (
            <div className="rounded-xl border border-border p-5 text-center">
              <p className="font-semibold">{t("Nichts gefunden.", "Nothing found.")}</p>
              <p className="mt-1 text-muted-foreground">{t("Schreib uns, wir helfen gern.", "Write to us, we're happy to help.")}</p>
              <Link to="/melden" state={{ subject: query }} className="mt-3 inline-flex items-center gap-1.5 btn-tactile rounded-md bg-blue px-4 py-2 font-semibold text-blue-foreground">
                <MessageSquarePlus className="size-4" /> {t("Problem melden", "Report a problem")}
              </Link>
            </div>
          )}
        </section>
      )}

      <section className="mt-8 grid gap-3 sm:grid-cols-2">
        <ActionCard to="/melden" icon={<MessageSquarePlus className="size-5" />} title={t("Problem melden", "Report a problem")} text={t("Auch ohne Konto. Die Antwort kommt per Mail.", "No account needed. The answer comes by email.")} />
        {hasLocal || !config?.statusUrl ? (
          <ActionCard to="/anfragen" icon={<Inbox className="size-5" />} title={t("Meine Anfragen", "My requests")} text={t("Antworten lesen und weiterschreiben.", "Read answers and reply.")} />
        ) : (
          <ActionCard href={config.statusUrl} icon={<Activity className="size-5" />} title={t("Status der Dienste", "Service status")} text={t("Läuft gerade alles? Hier siehst du es.", "Is everything running? See it here.")} />
        )}
      </section>
      {hasLocal && config?.statusUrl && (
        <p className="mt-3 text-center text-sm text-muted-foreground">
          <a href={config.statusUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 hover:text-foreground hover:underline underline-offset-4">
            <Activity className="size-4" /> {t("Status der Dienste ansehen", "See service status")}
          </a>
        </p>
      )}
      {groups.map((g) => {
        const list = (articles ?? []).filter((a) => a.group === g.id);
        if (articles && !list.length) return null;
        return (
          <section key={g.id} className="mt-10">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
              <span className="text-blue">{g.icon}</span> {g.title}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {articles === null
                ? [0, 1, 2, 3].map((i) => <div key={i} className="h-[76px] animate-pulse rounded-xl bg-secondary" />)
                : list.map((a) => (
                    <Link key={a.slug} to={`/artikel/${a.slug}`} className="group rounded-xl border border-border bg-background p-4 transition hover:border-blue hover:bg-secondary">
                      <span className="flex items-center justify-between gap-2 font-semibold">
                        {a.title}
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-blue" />
                      </span>
                      <span className="mt-1 block text-sm text-muted-foreground">{a.description}</span>
                    </Link>
                  ))}
            </div>
          </section>
        );
      })}
    </Shell>
  );
}
