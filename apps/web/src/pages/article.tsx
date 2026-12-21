import { Check, ChevronDown, ChevronLeft, ChevronRight, MessageSquarePlus, ThumbsDown, ThumbsUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Shell, Spinner } from "@/components/shell";
import { api, ApiError } from "@/utils/api";
import { LANG, t } from "@/utils/i18n";
import { useArticles } from "./home";

interface TocEntry {
  id: string;
  title: string;
  children: { id: string; title: string }[];
}

interface Article {
  slug: string;
  title: string;
  description: string;
  html: string;
  toc: TocEntry[];
}

function Toc({ toc, onPick }: { toc: TocEntry[]; onPick?: () => void }) {
  return (
    <ul className="space-y-1 text-[15px]">
      {toc.map((e) => (
        <li key={e.id}>
          <a href={`#${e.id}`} onClick={onPick} className="block rounded-md px-2 py-1 text-muted-foreground hover:bg-secondary hover:text-foreground">
            {e.title}
          </a>
          {e.children.length > 0 && (
            <ul className="ml-3 border-l border-border pl-1">
              {e.children.map((c) => (
                <li key={c.id}>
                  <a href={`#${c.id}`} onClick={onPick} className="block rounded-md px-2 py-0.5 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground">
                    {c.title}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

const VOTE_KEY = "support-feedback";

/** Already voted? (per device, so nobody is asked twice) */
function votedFor(slug: string) {
  try {
    return (JSON.parse(localStorage.getItem(VOTE_KEY) ?? "[]") as string[]).includes(slug);
  } catch {
    return false;
  }
}
function rememberVote(slug: string) {
  try {
    const list = (JSON.parse(localStorage.getItem(VOTE_KEY) ?? "[]") as string[]).filter((s) => s !== slug);
    localStorage.setItem(VOTE_KEY, JSON.stringify([...list, slug].slice(-200)));
  } catch {
    /* private window: then it is not remembered */
  }
}

/** "Did this help?" below the article. On no: briefly ask what was missing. */
function Helpful({ slug }: { slug: string }) {
  const [step, setStep] = useState<"ask" | "no" | "done">(() => (votedFor(slug) ? "done" : "ask"));
  const [comment, setComment] = useState("");

  useEffect(() => {
    setStep(votedFor(slug) ? "done" : "ask");
    setComment("");
  }, [slug]);

  async function send(helpful: boolean) {
    // optimistic: "Thanks" at once, the vote is sent in the background
    rememberVote(slug);
    setStep("done");
    await api(`/api/artikel/${encodeURIComponent(slug)}/feedback`, { json: { helpful, comment: helpful ? "" : comment, lang: LANG } }).catch(() => {
      /* feedback is voluntary: do not make a fuss about errors */
    });
  }

  if (step === "done") {
    return (
      <p className="mt-12 flex items-center gap-2 font-semibold" role="status">
        <Check className="size-5 text-green" /> {t("Danke für deine Rückmeldung!", "Thanks for your feedback!")}
      </p>
    );
  }
  return (
    <div className="mt-14 border-t border-border pt-8">
      <p className="text-2xl font-extrabold tracking-tight">{t("Hat das geholfen?", "Was this helpful?")}</p>
      {step === "ask" ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => void send(true)} className="btn-outline flex h-11 items-center gap-2 rounded-md px-5 font-semibold">
            <ThumbsUp className="size-4" /> {t("Ja", "Yes")}
          </button>
          <button type="button" onClick={() => setStep("no")} className="btn-outline flex h-11 items-center gap-2 rounded-md px-5 font-semibold">
            <ThumbsDown className="size-4" /> {t("Nein", "No")}
          </button>
        </div>
      ) : (
        <div className="mt-3">
          <label htmlFor="fb-comment" className="mb-1.5 block text-[15px] text-muted-foreground">
            {t("Was hat gefehlt? (freiwillig, wir antworten darauf nicht)", "What was missing? (optional, we don't reply to this)")}
          </label>
          <textarea
            id="fb-comment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={3}
            maxLength={500}
            className="field resize-y leading-relaxed"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void send(false)} className="flex items-center gap-1.5 btn-tactile rounded-md bg-support px-4 py-2 font-semibold text-support-foreground">
              {t("Absenden", "Send")}
            </button>
            <Link to="/melden" className="btn-outline flex items-center gap-1.5 rounded-md px-4 py-2 font-medium">
              <MessageSquarePlus className="size-4" /> {t("Lieber Problem melden", "Report a problem instead")}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ArticlePage() {
  const { slug = "" } = useParams();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const list = useArticles();
  const [article, setArticle] = useState<Article | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tocOpen, setTocOpen] = useState(false);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setArticle(null);
    setError(null);
    api<Article>(`/api/artikel/${encodeURIComponent(slug)}?lang=${LANG}`)
      .then((a) => {
        setArticle(a);
        document.title = `${a.title} · Support`;
      })
      .catch((e: ApiError) => setError(e.status === 404 ? t("Diesen Artikel gibt es nicht.", "This article doesn't exist.") : e.message));
  }, [slug]);

  // jump to the section (from search or the table of contents) and highlight it briefly
  useEffect(() => {
    if (!article) return;
    if (!hash) {
      window.scrollTo({ top: 0 });
      return;
    }
    const el = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!el) return;
    el.scrollIntoView({ block: "start" });
    el.classList.remove("jump-hit");
    void el.offsetWidth;
    el.classList.add("jump-hit");
  }, [article, hash]);

  // links in the article to other articles: stay in the app (no reload)
  function onClick(e: React.MouseEvent) {
    const a = (e.target as HTMLElement).closest("a");
    const href = a?.getAttribute("href");
    if (!a || !href || a.target === "_blank" || e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (href.startsWith("/")) {
      e.preventDefault();
      navigate(href);
    }
  }

  const i = list?.findIndex((a) => a.slug === slug) ?? -1;
  const prev = list && i > 0 ? list[i - 1] : undefined;
  const next = list && i >= 0 ? list[i + 1] : undefined;

  return (
    <Shell className="max-w-[78rem]">
      <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-16">
        <aside className="hidden lg:block">
          {article && article.toc.length > 1 && (
            <nav className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto pt-16" aria-label={t("Auf dieser Seite", "On this page")}>
              <p className="mb-2 px-2 font-bold">{t("Auf dieser Seite", "On this page")}</p>
              <Toc toc={article.toc} />
            </nav>
          )}
        </aside>
        <article className="min-w-0 max-w-[44rem]">
          <Link to="/" className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-md px-1 font-semibold text-support underline-offset-4 hover:underline">
            <ChevronLeft className="size-5" /> {t("Alle Hilfe-Artikel", "All help articles")}
          </Link>
          {error ? (
            <div className="py-10">
              <p className="text-2xl font-bold">{error}</p>
              <p className="mt-2 text-muted-foreground">{t("Vielleicht heißt er jetzt anders. Die Suche findet ihn.", "It may have a new name. Search will find it.")}</p>
              <Link to="/" className="btn-tactile mt-6 inline-flex h-12 items-center rounded-md bg-support px-5 font-bold text-support-foreground">{t("Hilfe durchsuchen", "Search help")}</Link>
            </div>
          ) : !article ? (
            <Spinner />
          ) : (
            <>
              <h1 className="mt-3 text-5xl font-extrabold leading-[0.98] tracking-[-0.035em] sm:text-6xl">{article.title}</h1>
              {article.description && <p className="mt-5 text-xl leading-snug text-muted-foreground">{article.description}</p>}

              {article.toc.length > 1 && (
                <div className="mt-7 rounded-xl border border-control-border lg:hidden">
                  <button type="button" onClick={() => setTocOpen((o) => !o)} aria-expanded={tocOpen} className="flex min-h-12 w-full items-center justify-between px-4 font-bold">
                    {t("Auf dieser Seite", "On this page")}
                    <ChevronDown className={`size-5 transition ${tocOpen ? "rotate-180" : ""}`} />
                  </button>
                  {tocOpen && (
                    <div className="border-t border-border p-2">
                      <Toc toc={article.toc} onPick={() => setTocOpen(false)} />
                    </div>
                  )}
                </div>
              )}

              {/* HTML from our own server (articles.ts): no raw HTML from the Markdown, links checked */}
              <div ref={body} onClick={onClick} className="article mt-10" dangerouslySetInnerHTML={{ __html: article.html }} />

              <Helpful slug={article.slug} />

              <div className="side-support mt-10 flex flex-wrap items-center gap-x-6 gap-y-4 p-6 sm:p-8">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-2xl font-extrabold tracking-tight">{t("Noch eine Frage offen?", "Still have a question?")}</p>
                  <p className="mt-1 text-desk-muted">{t("Schreib uns, die Antwort kommt per Mail.", "Write to us, the answer comes by email.")}</p>
                </div>
                <Link to="/melden" className="btn-tactile btn-user inline-flex h-12 items-center gap-2 rounded-md px-5 font-bold">
                  <MessageSquarePlus className="size-5" /> {t("Problem melden", "Report a problem")}
                </Link>
              </div>

              {(prev || next) && (
                <nav className="mt-10 flex flex-wrap justify-between gap-6" aria-label={t("Weitere Artikel", "More articles")}>
                  {prev && (
                    <Link to={`/artikel/${prev.slug}`} className="group">
                      <span className="flex items-center gap-1 text-[15px] text-muted-foreground"><ChevronLeft className="size-4" /> {t("Davor", "Before")}</span>
                      <span className="text-lg font-bold underline-offset-4 group-hover:underline">{prev.title}</span>
                    </Link>
                  )}
                  {next && (
                    <Link to={`/artikel/${next.slug}`} className="group ml-auto text-right">
                      <span className="flex items-center justify-end gap-1 text-[15px] text-muted-foreground">{t("Danach", "Next")} <ChevronRight className="size-4" /></span>
                      <span className="text-lg font-bold underline-offset-4 group-hover:underline">{next.title}</span>
                    </Link>
                  )}
                </nav>
              )}
            </>
          )}
        </article>
      </div>
    </Shell>
  );
}
