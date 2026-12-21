import { FileText, Loader2, Paperclip, Send, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Shell } from "@/components/shell";
import { useCategories } from "@/utils/categories";
import { api } from "@/utils/api";
import { LANG, t } from "@/utils/i18n";
import { saveLocalTicket } from "@/utils/local-tickets";
import { cn } from "@/utils/tw";
import { HitList, useSearch } from "./home";

const field = "w-full rounded-xl border border-border bg-secondary px-3.5 py-3 text-[16px] outline-none transition focus:border-blue focus:bg-background";
const label = "mb-1.5 block font-semibold";

const MAX_FILES = 3;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_BYTES = 10 * 1024 * 1024;
const ACCEPT = "image/png,image/jpeg,image/webp,image/gif,application/pdf";

function sizeLabel(n: number) {
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1).replace(".", LANG === "de" ? "," : ".")} MB`;
}

/** Datei → Base64 (ohne „data:…;base64,“) */
function toBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(new Error(t("Datei konnte nicht gelesen werden.", "Could not read the file.")));
    r.readAsDataURL(file);
  });
}

/** Woher jemand kommt: ?app=mail&build=abc1234 (z. B. aus „Hilfe“ in der eigenen App) */
function fromParams(search: string) {
  const p = new URLSearchParams(search);
  const clean = (v: string | null, max: number) => (v ? v.replace(/[^\w.:/#?=&-]/g, "").slice(0, max) : undefined);
  return { app: clean(p.get("app"), 20), build: clean(p.get("build"), 20), page: clean(p.get("seite"), 300) };
}

export default function Report() {
  const navigate = useNavigate();
  const location = useLocation();
  const presetSubject = (location.state as { subject?: string } | null)?.subject ?? "";
  const params = new URLSearchParams(location.search);

  const categories = useCategories().filter((c) => c.active);
  // ?thema=<kennung> wählt vor (zählt nur, wenn es die Kategorie gibt)
  const [category, setCategory] = useState<string>(() => params.get("thema") ?? "");
  const chosen = categories.some((c) => c.id === category) ? category : "";
  const [subject, setSubject] = useState(presetSubject);
  const [body, setBody] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState(""); // Honigtopf
  const [form, setForm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const hits = useSearch(subject);

  useEffect(() => {
    document.title = `${t("Problem melden", "Report a problem")} · Support`;
    api<{ token: string }>("/api/formular").then((r) => setForm(r.token)).catch(() => {});
  }, []);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    for (const f of Array.from(list)) {
      if (!ACCEPT.split(",").includes(f.type)) {
        toast.error(t(`${f.name}: nur Bilder (PNG, JPG, WebP, GIF) und PDF.`, `${f.name}: only images (PNG, JPG, WebP, GIF) and PDF.`));
        continue;
      }
      if (f.size > MAX_FILE_BYTES) {
        toast.error(t(`${f.name} ist zu groß (höchstens 5 MB).`, `${f.name} is too large (max. 5 MB).`));
        continue;
      }
      if (next.length >= MAX_FILES) {
        toast.error(t("Höchstens 3 Anhänge.", "At most 3 attachments."));
        break;
      }
      if (next.reduce((a, x) => a + x.size, 0) + f.size > MAX_TOTAL_BYTES) {
        toast.error(t("Anhänge zusammen höchstens 10 MB.", "Attachments together max. 10 MB."));
        break;
      }
      next.push(f);
    }
    setFiles(next);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (!chosen) return setError(t("Bitte ein Thema wählen.", "Please pick a topic."));
    setBusy(true);
    try {
      const meta = fromParams(location.search);
      const attached = await Promise.all(files.map(async (f) => ({ name: f.name, data: await toBase64(f) })));
      const r = await api<{ id: string | null; number: number | null; access?: string | null; mailed?: boolean }>("/api/anfragen", {
        json: { subject, body, category: chosen, lang: LANG, meta, files: attached, name, email, website, form },
      });
      if (r.access && r.number) {
        saveLocalTicket({ token: r.access, number: r.number, subject, at: new Date().toISOString() });
        navigate(`/anfrage?neu=${r.mailed ? "1" : "0"}#${r.access}`, { replace: true });
        return;
      }
      // Honigtopf: tut so, als ob
      navigate("/", { replace: true });
    } catch (err) {
      setError((err as Error).message);
      // Schein könnte abgelaufen sein: neuen holen
      api<{ token: string }>("/api/formular").then((x) => setForm(x.token)).catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      <h1 className="text-3xl font-bold tracking-tight">{t("Problem melden", "Report a problem")}</h1>
      <p className="mt-2 text-[17px] text-muted-foreground">
        {t("Beschreib kurz, was nicht geht. Die Antwort kommt per Mail.", "Briefly describe what's wrong. The answer comes by email.")}
      </p>

      <form onSubmit={submit} className="mt-6 space-y-6" noValidate>
        <fieldset>
          <legend className={label}>{t("Worum geht es?", "What is it about?")}</legend>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                aria-pressed={chosen === c.id}
                className={cn(
                  "rounded-md border px-3.5 py-2 text-[15px] font-medium transition",
                  chosen === c.id ? "border-blue bg-blue text-blue-foreground" : "border-border bg-background hover:bg-secondary",
                )}
              >
                {c[LANG] || c.de}
              </button>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="subject" className={label}>{t("Betreff", "Subject")}</label>
          <input id="subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={150} required placeholder={t("z. B. Anmelde-Mail kommt nicht an", "e.g. sign-in email does not arrive")} className={field} />
          {hits && hits.length > 0 && (
            <div className="mt-3">
              <p className="mb-2 text-sm font-semibold text-muted-foreground">{t("Vielleicht hilft das schon:", "Maybe this already helps:")}</p>
              <HitList hits={hits.slice(0, 3)} />
            </div>
          )}
        </div>

        <div>
          <label htmlFor="body" className={label}>{t("Was ist passiert?", "What happened?")}</label>
          <textarea
            id="body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={7}
            maxLength={20000}
            required
            placeholder={t("Was hast du gemacht, was hast du erwartet, was kam stattdessen? Gerät und Browser helfen auch.", "What did you do, what did you expect, what happened instead? Device and browser help too.")}
            className={cn(field, "resize-y leading-relaxed")}
          />
        </div>

        <div>
          <p className={label}>
            {t("Anhänge", "Attachments")} <span className="font-normal text-muted-foreground">({t("freiwillig", "optional")})</span>
          </p>
          {files.length > 0 && (
            <ul className="mb-3 space-y-2">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center gap-3 rounded-xl border border-border bg-background px-3 py-2">
                  <FileText className="size-5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
                  <span className="shrink-0 text-sm text-muted-foreground">{sizeLabel(f.size)}</span>
                  <button
                    type="button"
                    onClick={() => setFiles(files.filter((_, j) => j !== i))}
                    aria-label={t(`${f.name} entfernen`, `Remove ${f.name}`)}
                    className="btn-secondary grid size-8 shrink-0 place-items-center rounded-md"
                  >
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {files.length < MAX_FILES && (
            <button type="button" onClick={() => fileInput.current?.click()} className="btn-outline flex items-center gap-2 rounded-md px-4 py-2 font-medium">
              <Paperclip className="size-4" /> {t("Bildschirmfoto oder PDF anhängen", "Attach screenshot or PDF")}
            </button>
          )}
          <input ref={fileInput} type="file" accept={ACCEPT} multiple hidden onChange={(e) => addFiles(e.target.files)} />
          <p className="mt-1.5 text-sm text-muted-foreground">{t("Bis zu 3 Dateien, je höchstens 5 MB.", "Up to 3 files, max. 5 MB each.")}</p>
        </div>

        {(
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="email" className={label}>{t("Deine Mail-Adresse", "Your email address")}</label>
              <input id="email" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} className={field} />
              <p className="mt-1.5 text-sm text-muted-foreground">{t("Dorthin kommt unsere Antwort.", "Our answer goes there.")}</p>
            </div>
            <div>
              <label htmlFor="name" className={label}>
                {t("Name", "Name")} <span className="font-normal text-muted-foreground">({t("freiwillig", "optional")})</span>
              </label>
              <input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={field} />
            </div>
            {/* Honigtopf: für Menschen unsichtbar, Bots füllen es aus */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
              <label htmlFor="website">Website</label>
              <input id="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-xl bg-red/12 px-4 py-3 font-medium text-red">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3 pb-4">
          <button
            type="submit"
            disabled={busy || !form}
            className="flex items-center gap-2 btn-tactile rounded-md bg-blue px-6 py-3 text-[17px] font-semibold text-blue-foreground disabled:opacity-50"
          >
            {busy ? <Loader2 className="size-5 animate-spin" /> : <Send className="size-5" />}
            {t("Absenden", "Send")}
          </button>
          <Link to="/" className="btn-outline rounded-md px-4 py-3 font-medium">{t("Abbrechen", "Cancel")}</Link>
        </div>
        {(
          <p className="-mt-4 pb-2 text-sm text-muted-foreground">
            {t("Wir speichern deine Nachricht und Adresse nur, um dir zu antworten.", "We only store your message and address to answer you.")}
          </p>
        )}
      </form>
    </Shell>
  );
}
