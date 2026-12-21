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

/** Schon abgestimmt? (pro Gerät, damit niemand zweimal gefragt wird) */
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
    /* privates Fenster: dann eben nicht merken */
  }
}

/** „Hat das geholfen?“ unter dem Artikel. Bei Nein: kurz fragen, was gefehlt hat. */
function Helpful({ slug }: { slug: string }) {
  const [step, setStep] = useState<"ask" | "no" | "done">(() => (votedFor(slug) ? "done" : "ask"));
  const [comment, setComment] = useState("");

  useEffect(() => {
    setStep(votedFor(slug) ? "done" : "ask");
    setComment("");
  }, [slug]);

  async function send(helpful: boolean) {
    // optimistisch: „Danke“ sofort, die Stimme geht im Hintergrund raus
    rememberVote(slug);
    setStep("done");
    await api(`/api/artikel/${encodeURIComponent(slug)}/feedback`, { json: { helpful, comment: helpful ? "" : comment, lang: LANG } }).catch(() => {
      /* Feedback ist freiwillig: Fehler nicht groß melden */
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
    <div className="mt-12 rounded-xl border border-border p-5">
      <p className="font-semibold">{t("Hat das geholfen?", "Was this helpful?")}</p>
      {step === "ask" ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => void send(true)} className="btn-secondary flex items-center gap-1.5 rounded-md px-4 py-2 font-semibold">
            <ThumbsUp className="size-4" /> {t("Ja", "Yes")}
          </button>
          <button type="button" onClick={() => setStep("no")} className="btn-secondary flex items-center gap-1.5 rounded-md px-4 py-2 font-semibold">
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
            className="w-full resize-y rounded-xl border border-border bg-secondary px-3.5 py-2.5 text-[16px] leading-relaxed outline-none focus:border-blue focus:bg-background"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void send(false)} className="flex items-center gap-1.5 btn-tactile rounded-md bg-blue px-4 py-2 font-semibold text-blue-foreground">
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

  // zum Abschnitt springen (aus der Suche oder dem Inhaltsverzeichnis), kurz aufleuchten lassen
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

  // Links im Artikel auf andere Artikel: in der App bleiben (kein Neuladen)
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
    <Shell wide>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_14rem] lg:gap-10">
        <article className="min-w-0">
          <Link to="/" className="-ml-1 inline-flex items-center gap-0.5 rounded-md px-1 py-0.5 text-[15px] font-medium text-blue hover:bg-secondary">
            <ChevronLeft className="size-4" /> {t("Hilfe", "Help")}
          </Link>
          {error ? (
            <div className="py-16 text-center">
              <p className="text-lg font-semibold">{error}</p>
              <Link to="/" className="mt-4 inline-block btn-tactile rounded-md bg-blue px-4 py-2 font-semibold text-blue-foreground">{t("Zur Übersicht", "To the overview")}</Link>
            </div>
          ) : !article ? (
            <Spinner />
          ) : (
            <>
              <h1 className="mt-2 text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{article.title}</h1>
              {article.description && <p className="mt-2 text-lg text-muted-foreground">{article.description}</p>}

              {article.toc.length > 1 && (
                <div className="mt-5 rounded-xl border border-border lg:hidden">
                  <button type="button" onClick={() => setTocOpen((o) => !o)} aria-expanded={tocOpen} className="flex w-full items-center justify-between px-4 py-3 font-semibold">
                    {t("Auf dieser Seite", "On this page")}
                    <ChevronDown className={`size-4 transition ${tocOpen ? "rotate-180" : ""}`} />
                  </button>
                  {tocOpen && (
                    <div className="border-t border-border px-2 py-2">
                      <Toc toc={article.toc} onPick={() => setTocOpen(false)} />
                    </div>
                  )}
                </div>
              )}

              {/* HTML vom eigenen Server (articles.ts): ohne rohes HTML aus dem Markdown, Links geprüft */}
              <div ref={body} onClick={onClick} className="article mt-7" dangerouslySetInnerHTML={{ __html: article.html }} />

              <Helpful slug={article.slug} />

              <div className="mt-6 rounded-xl bg-secondary p-5">
                <p className="font-semibold">{t("Nicht gefunden, was du suchst?", "Didn't find what you were looking for?")}</p>
                <p className="mt-1 text-muted-foreground">{t("Schreib uns. Die Antwort kommt per Mail.", "Write to us. The answer comes by email.")}</p>
                <Link to="/melden" className="mt-3 inline-flex items-center gap-1.5 btn-tactile rounded-md bg-blue px-4 py-2 font-semibold text-blue-foreground">
                  <MessageSquarePlus className="size-4" /> {t("Problem melden", "Report a problem")}
                </Link>
              </div>

              {(prev || next) && (
                <nav className="mt-8 grid gap-3 sm:grid-cols-2">
                  {prev ? (
                    <Link to={`/artikel/${prev.slug}`} className="rounded-xl border border-border p-4 hover:bg-secondary">
                      <span className="flex items-center gap-1 text-sm text-muted-foreground"><ChevronLeft className="size-4" /> {t("Zurück", "Previous")}</span>
                      <span className="mt-0.5 block font-semibold">{prev.title}</span>
                    </Link>
                  ) : <span />}
                  {next && (
                    <Link to={`/artikel/${next.slug}`} className="rounded-xl border border-border p-4 text-right hover:bg-secondary">
                      <span className="flex items-center justify-end gap-1 text-sm text-muted-foreground">{t("Weiter", "Next")} <ChevronRight className="size-4" /></span>
                      <span className="mt-0.5 block font-semibold">{next.title}</span>
                    </Link>
                  )}
                </nav>
              )}
            </>
          )}
        </article>
        {article && article.toc.length > 1 && (
          <aside className="hidden lg:block">
            <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pt-8">
              <p className="mb-2 px-2 text-sm font-semibold">{t("Auf dieser Seite", "On this page")}</p>
              <Toc toc={article.toc} />
            </div>
          </aside>
        )}
      </div>
    </Shell>
  );
}
