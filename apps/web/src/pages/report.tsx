import { Check, Loader2, Paperclip, Send } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Attachments, encodeFiles } from "@/components/attachments";
import { Shell } from "@/components/shell";
import { api } from "@/utils/api";
import { useMaybeUser } from "@/utils/auth";
import { categoryLabel, useCategories } from "@/utils/categories";
import { loadDraft, saveDraft } from "@/utils/drafts";
import { LANG, t } from "@/utils/i18n";
import { saveLocalTicket } from "@/utils/local-tickets";
import { cn } from "@/utils/tw";
import { HitList, useSearch } from "./home";

const label = "mb-2 block text-lg font-bold";
const DRAFT = "report";

/** Where someone comes from: ?app=mail&build=abc1234 (e.g. from "Help" in your own app) */
function fromParams(search: string) {
  const p = new URLSearchParams(search);
  const clean = (v: string | null, max: number) => (v ? v.replace(/[^\w.:/#?=&-]/g, "").slice(0, max) : undefined);
  return { app: clean(p.get("app"), 20), build: clean(p.get("build"), 20), page: clean(p.get("seite"), 300) };
}

const emptyForm = { category: "", subject: "", body: "", name: "", email: "" };

/** The slip on the right: exactly what support gets, filled in while typing */
function Slip({ form, topic, files }: { form: typeof emptyForm; topic: string; files: number }) {
  const gap = (s: string) => <span className="text-muted-foreground">{s}</span>;
  return (
    <div className="side-support p-6 xl:p-8">
      <h2 className="text-2xl font-extrabold tracking-tight">{t("Das kommt bei uns an", "This is what we get")}</h2>
      <div className="mt-5 rounded-2xl rounded-bl-[0.25rem] bg-background p-5 text-foreground">
        <p className="text-[15px]">{topic || gap(t("Thema fehlt noch", "No topic yet"))}</p>
        <p className="mt-1 break-words text-xl font-bold leading-snug">{form.subject.trim() || gap(t("Betreff fehlt noch", "No subject yet"))}</p>
        <p className="msg-body mt-3 line-clamp-[10] leading-relaxed">{form.body.trim() || gap(t("Beschreibung fehlt noch", "No description yet"))}</p>
        {files > 0 && (
          <p className="mt-3 flex items-center gap-1.5 text-[15px] font-semibold">
            <Paperclip className="size-4" /> {files === 1 ? t("1 Anhang", "1 attachment") : t(`${files} Anhänge`, `${files} attachments`)}
          </p>
        )}
        <p className="mt-4 break-all border-t border-border pt-3 text-[15px]">
          {form.name.trim() && <strong>{form.name.trim()} </strong>}
          {form.email.trim() || gap(t("Mail-Adresse fehlt noch", "No email address yet"))}
        </p>
      </div>
      <p className="mt-4 text-[15px] text-desk-muted">{t("Wir speichern das nur, um dir zu antworten.", "We only store this to answer you.")}</p>
    </div>
  );
}

export default function Report() {
  const navigate = useNavigate();
  const location = useLocation();
  const presetSubject = (location.state as { subject?: string } | null)?.subject ?? "";
  const params = new URLSearchParams(location.search);

  const allCategories = useCategories();
  const categories = allCategories.filter((c) => c.active);
  const [form, setForm] = useState(() => {
    const draft = { ...emptyForm, ...loadDraft<Partial<typeof emptyForm>>(DRAFT, {}) };
    // ?thema=<id> preselects (only counts if the category exists)
    return { ...draft, subject: presetSubject || draft.subject, category: params.get("thema") ?? draft.category };
  });
  // signed in: the address is already known (still editable)
  const known = useMaybeUser()?.email;
  useEffect(() => {
    if (known) setForm((f) => (f.email ? f : { ...f, email: known }));
  }, [known]);
  const set = (change: Partial<typeof emptyForm>) => setForm((f) => ({ ...f, ...change }));
  const chosen = categories.some((c) => c.id === form.category) ? form.category : "";
  const [website, setWebsite] = useState(""); // honeypot
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const hits = useSearch(form.subject);

  useEffect(() => {
    document.title = `${t("Problem melden", "Report a problem")} · Support`;
    api<{ token: string }>("/api/formular").then((r) => setToken(r.token)).catch(() => {});
  }, []);
  useEffect(() => saveDraft(DRAFT, Object.entries(form).some(([k, v]) => v.trim() && !(k === "email" && v === known)) ? form : null), [form, known]);

  // same limits as the server (api.ts, createFromWeb)
  const missing = [
    !chosen && { id: "topic", text: t("Thema wählen", "Pick a topic") },
    form.subject.trim().length < 3 && { id: "subject", text: t("Betreff schreiben", "Write a subject") },
    form.body.trim().length < 10 && { id: "body", text: t("Kurz beschreiben, was passiert ist", "Briefly describe what happened") },
    !/^\S+@\S+\.\S+$/.test(form.email.trim()) && { id: "email", text: t("Mail-Adresse eintragen", "Enter your email address") },
  ].filter((x) => !!x);
  const bad = (id: string) => tried && missing.some((m) => m.id === id);
  const field = (id: string) => cn("field text-[17px]", bad(id) && "border-2 border-red");

  function jump(id: string) {
    const el = document.getElementById(id);
    el?.scrollIntoView({ block: "center" });
    el?.focus({ preventScroll: true });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setTried(true);
    if (missing.length) return jump(missing[0]!.id);
    setBusy(true);
    try {
      const r = await api<{ id: string | null; number: number | null; access?: string | null; mailed?: boolean }>("/api/anfragen", {
        json: { ...form, category: chosen, lang: LANG, meta: fromParams(location.search), files: await encodeFiles(files), website, form: token },
      });
      saveDraft(DRAFT, null);
      if (r.access && r.number) {
        saveLocalTicket({ token: r.access, number: r.number, subject: form.subject, at: new Date().toISOString() });
        navigate(`/anfrage?neu=${r.mailed ? "1" : "0"}#${r.access}`, { replace: true });
        return;
      }
      // honeypot: act as if it worked
      navigate("/", { replace: true });
    } catch (err) {
      setError((err as Error).message);
      // the form token may have expired: get a new one
      api<{ token: string }>("/api/formular").then((x) => setToken(x.token)).catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell className="max-w-[78rem]">
      <div className="lg:grid lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-14">
        <div>
          <h1 className="pt-4 text-5xl font-extrabold leading-[0.95] tracking-[-0.035em] sm:text-6xl">{t("Problem melden", "Report a problem")}</h1>
          <p className="mt-4 text-lg text-muted-foreground">{t("Die Antwort kommt per Mail. Ein Konto brauchst du nicht.", "The answer comes by email. You don't need an account.")}</p>

          <form onSubmit={submit} className="mt-10 space-y-9" noValidate>
            <fieldset>
              <legend className={label}>{t("Worum geht es?", "What is it about?")}</legend>
              <div id="topic" tabIndex={-1} className={cn("flex flex-wrap gap-2 rounded-xl outline-none", bad("topic") && "ring-2 ring-red ring-offset-4 ring-offset-background")}>
                {categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => set({ category: c.id })}
                    aria-pressed={chosen === c.id}
                    className={cn("flex h-11 items-center gap-1.5 rounded-full border px-4 font-semibold", chosen === c.id ? "border-user-strong bg-user text-user-foreground" : "border-control-border hover:bg-secondary")}
                  >
                    {chosen === c.id && <Check className="size-4" strokeWidth={3} aria-hidden />}
                    {categoryLabel(categories, c.id)}
                  </button>
                ))}
              </div>
            </fieldset>

            <div>
              <label htmlFor="subject" className={label}>{t("Betreff", "Subject")}</label>
              <input id="subject" value={form.subject} onChange={(e) => set({ subject: e.target.value })} maxLength={150} required aria-invalid={bad("subject")} placeholder={t("Anmelde-Mail kommt nicht an", "Sign-in email does not arrive")} className={field("subject")} />
              {hits && hits.length > 0 && (
                <div className="mt-3 rounded-2xl rounded-bl-[0.25rem] bg-user-soft p-3">
                  <p className="mb-2 px-2 font-semibold">{t("Vielleicht hilft das schon:", "Maybe this already helps:")}</p>
                  <HitList hits={hits.slice(0, 3)} />
                </div>
              )}
            </div>

            <div>
              <label htmlFor="body" className={label}>{t("Was ist passiert?", "What happened?")}</label>
              <textarea
                id="body"
                value={form.body}
                onChange={(e) => set({ body: e.target.value })}
                rows={7}
                maxLength={20000}
                required
                aria-invalid={bad("body")}
                aria-describedby="body-hint"
                className={cn(field("body"), "resize-y leading-relaxed")}
              />
              <p id="body-hint" className="mt-2 text-[15px] text-muted-foreground">{t("Was hast du gemacht, was kam stattdessen? Gerät und Browser helfen uns auch.", "What did you do, what happened instead? Device and browser help us too.")}</p>
              <div className="mt-4"><Attachments files={files} setFiles={setFiles} /></div>
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              <div>
                <label htmlFor="email" className={label}>{t("Deine Mail-Adresse", "Your email address")}</label>
                <input id="email" type="email" inputMode="email" autoComplete="email" value={form.email} onChange={(e) => set({ email: e.target.value })} required maxLength={254} aria-invalid={bad("email")} className={field("email")} />
                <p className="mt-2 text-[15px] text-muted-foreground">{t("Dorthin kommt unsere Antwort.", "Our answer goes there.")}</p>
              </div>
              <div>
                <label htmlFor="name" className={label}>
                  {t("Name", "Name")} <span className="text-base font-normal text-muted-foreground">{t("(freiwillig)", "(optional)")}</span>
                </label>
                <input id="name" autoComplete="name" value={form.name} onChange={(e) => set({ name: e.target.value })} maxLength={80} className={field("name")} />
              </div>
              {/* honeypot: invisible to people, bots fill it in */}
              <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
                <label htmlFor="website">Website</label>
                <input id="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
              </div>
            </div>

            <div className="border-t border-border pt-6">
              {missing.length > 0 ? (
                <div className="mb-5" aria-live="polite">
                  <p className="font-bold">{missing.length === 1 ? t("Noch 1 Sache fehlt:", "1 thing is missing:") : t(`Noch ${missing.length} Sachen fehlen:`, `${missing.length} things are missing:`)}</p>
                  <ul className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1">
                    {missing.map((m) => (
                      <li key={m.id}>
                        <button type="button" onClick={() => jump(m.id)} className={cn("font-medium underline underline-offset-4", tried ? "text-red" : "text-support")}>{m.text}</button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="mb-5 flex items-center gap-2 font-bold" aria-live="polite"><Check className="size-5 text-green" strokeWidth={3} /> {t("Alles da. Du kannst absenden.", "All set. You can send it.")}</p>
              )}
              {error && <p role="alert" className="mb-5 rounded-xl border-2 border-red px-4 py-3 font-semibold text-red">{error}</p>}
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={busy || !token} className="btn-tactile btn-action flex h-13 items-center gap-2.5 rounded-md px-7 text-lg font-bold disabled:opacity-50">
                  {busy ? <Loader2 className="size-5 animate-spin" /> : <Send className="size-5" />}
                  {t("Absenden", "Send")}
                </button>
                <Link to="/" onClick={() => saveDraft(DRAFT, null)} className="btn-outline flex h-13 items-center rounded-md px-5 font-semibold">{t("Verwerfen", "Discard")}</Link>
              </div>
            </div>
          </form>
        </div>
        <aside className="hidden lg:block">
          <div className="sticky top-24 pt-4">
            <Slip form={form} topic={chosen ? categoryLabel(categories, chosen) : ""} files={files.length} />
          </div>
        </aside>
      </div>
    </Shell>
  );
}
