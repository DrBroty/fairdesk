import { ArrowRight, MessageSquarePlus, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Shell, useConfig } from "@/components/shell";
import { TurnMark } from "@/components/turn";
import { api } from "@/utils/api";
import { shortDate } from "@/utils/date";
import { LANG, t } from "@/utils/i18n";
import { useMyTickets, type MyTicket } from "@/utils/my-tickets";
import { cn } from "@/utils/tw";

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

/** search across all articles, results while typing */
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

export function HitList({ hits }: { hits: Hit[] }) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-xl bg-background text-foreground">
      {hits.map((h) => (
        <li key={`${h.slug}#${h.anchor}`}>
          <Link to={hitHref(h)} className="block px-5 py-3.5 hover:bg-secondary focus-visible:-outline-offset-4">
            <span className="block text-[17px] font-bold">
              {h.title}
              {h.heading && <span className="font-normal text-muted-foreground"> / {h.heading}</span>}
            </span>
            <span className="mt-0.5 line-clamp-2 block text-[15px] text-muted-foreground">{h.snippet}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Right half without own requests: write to support, and what happens then */
function WriteToUs({ subject }: { subject: string }) {
  return (
    <>
      <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t("Schreib uns", "Write to us")}</h2>
      <p className="mt-3 max-w-[38ch] text-[17px] text-desk-muted">
        {t("Ohne Konto. Die Antwort kommt per Mail, und du siehst jederzeit, wer gerade dran ist.", "No account needed. The answer comes by email, and you can always see whose turn it is.")}
      </p>
      <div className="min-h-8 flex-1" />
      <Link to="/melden" state={{ subject }} className="btn-tactile btn-action inline-flex h-13 items-center gap-2.5 self-start rounded-md px-6 text-lg font-bold">
        <MessageSquarePlus className="size-5" /> {t("Problem melden", "Report a problem")}
      </Link>
    </>
  );
}

/** Right half with own requests: where they stand */
function YourRequests({ list }: { list: MyTicket[] }) {
  // your turn first, then ours, finished ones last
  const order = { answered: 0, open: 1, closed: 2 };
  const shown = [...list].sort((a, b) => order[a.status] - order[b.status]).slice(0, 3);
  return (
    <>
      <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t("Deine Anfragen", "Your requests")}</h2>
      <ul className="mt-5 divide-y divide-desk-line border-y border-desk-line">
        {shown.map((x) => (
          <li key={x.key}>
            <Link to={x.to} className="block py-3.5 underline-offset-4 hover:underline">
              <span className="line-clamp-2 text-[17px] font-bold">{x.subject}</span>
              <span className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-desk-muted">
                <TurnMark status={x.status} onDesk className="text-desk-foreground" />
                <span className="text-sm tabular-nums">#{x.number}, {shortDate(x.at)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="min-h-6 flex-1" />
      <div className="flex flex-wrap gap-3">
        <Link to="/anfragen" className="btn-tactile btn-action inline-flex h-12 items-center rounded-md px-5 font-bold">{t("Alle ansehen", "See all")}</Link>
        <Link to="/melden" className="inline-flex h-12 items-center rounded-md border border-desk-muted px-5 font-semibold">{t("Neues Problem melden", "Report a new problem")}</Link>
      </div>
    </>
  );
}

/** Start: the two sides of the desk. Left you ask and search, right support answers. */
export default function Home() {
  const config = useConfig();
  const articles = useArticles();
  const [query, setQuery] = useState("");
  const hits = useSearch(query);
  const input = useRef<HTMLInputElement>(null);
  const { list } = useMyTickets();

  const name = config?.productName ?? "";
  useEffect(() => {
    if (name) document.title = `Support · ${name}`;
  }, [name]);

  return (
    <Shell>
      <div className={cn("grid gap-2 lg:grid-cols-[1.7fr_1fr]", hits !== null && "items-start")}>
        <section className="side-user flex min-h-[21rem] flex-col p-6 sm:p-10 lg:min-h-[31rem] lg:p-14">
          <h1 className="text-[clamp(3rem,8.5vw,7rem)] font-extrabold leading-[0.92] tracking-[-0.045em]">{t("Was ist los?", "What's wrong?")}</h1>
          <p className="mt-5 max-w-[44ch] text-lg text-user-muted sm:text-xl">{t("Beschreib es mit ein paar Worten. Passende Hilfe erscheint sofort.", "Describe it in a few words. Matching help shows up right away.")}</p>
          <div className="min-h-8 flex-1" />
          <div className="relative">
            <Search className="pointer-events-none absolute left-5 top-1/2 size-6 -translate-y-1/2 text-foreground" />
            <input
              ref={input}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("Login geht nicht", "Login fails")}
              aria-label={t("Hilfe durchsuchen", "Search help")}
              enterKeyHint="search"
              className="h-16 w-full rounded-xl bg-background pl-14 pr-14 text-lg text-foreground sm:h-[4.5rem] sm:text-xl [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  input.current?.focus();
                }}
                aria-label={t("Suche leeren", "Clear search")}
                className="btn-outline absolute right-3 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-md"
              >
                <X className="size-5" />
              </button>
            )}
          </div>
          <div aria-live="polite">
            {hits !== null && (
              <div className="mt-2 space-y-2">
                {hits.length > 0 && <HitList hits={hits.slice(0, 5)} />}
                <Link to="/melden" state={{ subject: query.trim() }} className="flex items-center gap-4 rounded-xl bg-background px-5 py-4 text-foreground hover:bg-secondary">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] font-bold">{hits.length ? t("Nicht dabei?", "Not in the list?") : t("Dazu gibt es noch keinen Artikel.", "There is no article about this yet.")}</span>
                    <span className="block text-[15px] text-muted-foreground">{t("Schick uns deine Frage, der Text wird übernommen.", "Send us your question, the text is carried over.")}</span>
                  </span>
                  <ArrowRight className="size-5 shrink-0" />
                </Link>
              </div>
            )}
          </div>
        </section>

        <section className="side-support flex flex-col p-6 sm:p-10 lg:min-h-[31rem]">{list?.length ? <YourRequests list={list} /> : <WriteToUs subject={query.trim()} />}</section>
      </div>

      {(articles === null || articles.length > 0) && (
        <section className="mt-16 lg:grid lg:grid-cols-[1fr_2.2fr] lg:gap-12">
          <h2 className="text-3xl font-extrabold tracking-tight">{t("Zum Nachlesen", "Read up on it")}</h2>
          <ul className="mt-5 border-t border-border lg:mt-0 lg:border-t-0">
            {articles === null
              ? [0, 1, 2].map((i) => <li key={i} className="my-3 h-16 animate-pulse rounded-md bg-secondary" />)
              : articles.map((a) => (
                  <li key={a.slug} className="border-b border-border first:lg:-mt-4">
                    <Link to={`/artikel/${a.slug}`} className="group block py-4">
                      <span className="text-xl font-bold decoration-user-strong decoration-[3px] underline-offset-[6px] group-hover:underline">{a.title}</span>
                      <span className="mt-1 block max-w-[65ch] text-muted-foreground">{a.description}</span>
                    </Link>
                  </li>
                ))}
          </ul>
        </section>
      )}
    </Shell>
  );
}
