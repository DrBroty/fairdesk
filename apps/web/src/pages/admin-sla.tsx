import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Spinner } from "@/components/shell";
import { AdminPage, AdminsOnly } from "@/pages/admin-tools";
import { api } from "@/utils/api";
import { useMaybeUser } from "@/utils/auth";
import { LANG, t } from "@/utils/i18n";
import { PRIORITIES, type Priority } from "@/utils/sla";
import { cn } from "@/utils/tw";

// Deadlines per priority and working hours (admins only). Server: sla.ts

interface Hours {
  days: number[];
  from: string;
  to: string;
  tz: string;
}
interface Settings {
  enabled: boolean;
  /** minutes, null = no deadline */
  targets: Record<Priority, { first: number | null; resolve: number | null }>;
  hours: Hours | null;
}
type Part = "first" | "resolve";

const input = "h-11 rounded-md border border-control-border bg-background px-3 text-base tabular-nums";

/** minutes ↔ hours as text ("1,5" in German, "1.5" in English) */
const toText = (min: number | null) => (min === null ? "" : String(Math.round((min / 60) * 100) / 100).replace(".", LANG === "en" ? "." : ","));
const toMinutes = (s: string) => (s.trim() ? Math.round(Number(s.trim().replace(",", ".")) * 60) : null);

const myZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const zones = (current: string) => [...new Set([current, "UTC", ...(Intl.supportedValuesOf?.("timeZone") ?? [])])].sort();
/** 1 = Monday … 7 = Sunday */
const dayName = (d: number, style: "short" | "long") => new Date(Date.UTC(2024, 0, d)).toLocaleDateString(LANG === "en" ? "en-GB" : "de-DE", { weekday: style, timeZone: "UTC" }).replace(".", "");

export function AdminSla() {
  const user = useMaybeUser();
  const isTeam = !!user?.team;
  const [enabled, setEnabled] = useState(false);
  const [texts, setTexts] = useState<Record<string, string> | null>(null);
  const [useHours, setUseHours] = useState(false);
  const [hours, setHours] = useState<Hours>({ days: [1, 2, 3, 4, 5], from: "09:00", to: "17:00", tz: myZone() });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isTeam) return;
    api<Settings>("/api/admin/sla")
      .then((s) => {
        setEnabled(s.enabled);
        setTexts(Object.fromEntries(PRIORITIES.flatMap(({ id }) => (["first", "resolve"] as Part[]).map((k) => [`${id}.${k}`, toText(s.targets[id][k])]))));
        setUseHours(!!s.hours);
        if (s.hours) setHours(s.hours);
      })
      .catch((e: Error) => toast.error(e.message));
  }, [isTeam]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !texts) return;
    const targets = Object.fromEntries(PRIORITIES.map(({ id }) => [id, { first: toMinutes(texts[`${id}.first`]!), resolve: toMinutes(texts[`${id}.resolve`]!) }]));
    // NaN would arrive as null (= no deadline)
    if (Object.values(targets).some((x) => Number.isNaN(x.first) || Number.isNaN(x.resolve))) return void toast.error(t("Bitte bei den Fristen nur Zahlen eingeben.", "Please enter only numbers for the deadlines."));
    setBusy(true);
    try {
      await api("/api/admin/sla", { json: { enabled, targets, hours: useHours ? hours : null } });
      toast.success(t("Gespeichert.", "Saved."));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const check = "flex min-h-11 cursor-pointer items-center gap-3 font-semibold";
  const box = "size-5 shrink-0 accent-support";

  return (
    <AdminPage title={t("Fristen (SLA)", "Deadlines (SLA)")} intro={t(
          "Wie schnell Anfragen beantwortet und gelöst sein sollen. Die Uhr steht, solange der Kunde dran ist. Admins und Agenten bekommen eine Mail, wenn eine Frist bald abläuft und wenn sie vorbei ist.",
          "How fast requests should be answered and solved. The clock stops while you wait for the customer. Admins and agents get an email when a deadline is close and when it has passed.",
        )}>
      {texts === null ? (
        <Spinner />
      ) : (
        <form onSubmit={save} className="mt-8 max-w-2xl">
          {!user?.admin && <div className="mb-8"><AdminsOnly /></div>}
          <fieldset disabled={!user?.admin} className="min-w-0 space-y-8">
          <label className={check}>
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className={box} />
            {t("Fristen einschalten", "Turn deadlines on")}
          </label>

          <fieldset>
            <legend className="text-2xl font-extrabold tracking-tight">{t("Fristen in Stunden", "Deadlines in hours")}</legend>
            <div className="mt-3 grid grid-cols-[5.5rem_1fr_1fr] items-center gap-x-3 gap-y-2 sm:grid-cols-[8rem_10rem_10rem]">
              <span />
              <span className="self-end text-sm text-muted-foreground">{t("Erste Antwort", "First answer")}</span>
              <span className="self-end text-sm text-muted-foreground">{t("Lösung", "Resolution")}</span>
              {PRIORITIES.map(({ id, name }) => (
                <div key={id} className="contents">
                  <span className="font-semibold">{name()}</span>
                  {(["first", "resolve"] as Part[]).map((k) => (
                    <input
                      key={k}
                      inputMode="decimal"
                      value={texts[`${id}.${k}`]}
                      onChange={(e) => setTexts({ ...texts, [`${id}.${k}`]: e.target.value })}
                      placeholder={t("keine", "none")}
                      aria-label={`${name()}: ${k === "first" ? t("Erste Antwort in Stunden", "First answer in hours") : t("Lösung in Stunden", "Resolution in hours")}`}
                      className={cn(input, "w-full min-w-0")}
                    />
                  ))}
                </div>
              ))}
            </div>
            <p className="mt-3 text-sm text-muted-foreground">{t("Leer = keine Frist. 0,5 = 30 Minuten.", "Empty = no deadline. 0.5 = 30 minutes.")}</p>
          </fieldset>

          <fieldset>
            <legend className="text-2xl font-extrabold tracking-tight">{t("Arbeitszeiten", "Working hours")}</legend>
            <label className={cn(check, "mt-1")}>
              <input type="checkbox" checked={useHours} onChange={(e) => setUseHours(e.target.checked)} className={box} />
              {t("Fristen nur in der Arbeitszeit zählen", "Count deadlines only during working hours")}
            </label>
            {useHours ? (
              <div className="mt-2 space-y-4">
                <div className="flex flex-wrap gap-2">
                  {[1, 2, 3, 4, 5, 6, 7].map((d) => {
                    const on = hours.days.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={on}
                        aria-label={dayName(d, "long")}
                        onClick={() => setHours({ ...hours, days: on ? hours.days.filter((x) => x !== d) : [...hours.days, d].sort() })}
                        className={cn("h-11 min-w-12 rounded-md border px-2 font-semibold", on ? "border-transparent bg-support text-support-foreground" : "border-control-border bg-background text-foreground")}
                      >
                        {dayName(d, "short")}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-3">
                  <label>
                    <span className="mb-1.5 block font-semibold">{t("Von", "From")}</span>
                    <input type="time" required value={hours.from} onChange={(e) => setHours({ ...hours, from: e.target.value })} className={input} />
                  </label>
                  <label>
                    <span className="mb-1.5 block font-semibold">{t("Bis", "To")}</span>
                    <input type="time" required value={hours.to} onChange={(e) => setHours({ ...hours, to: e.target.value })} className={input} />
                  </label>
                  <label className="min-w-0 basis-full sm:basis-64">
                    <span className="mb-1.5 block font-semibold">{t("Zeitzone", "Time zone")}</span>
                    <select value={hours.tz} onChange={(e) => setHours({ ...hours, tz: e.target.value })} className={cn(input, "w-full")}>
                      {zones(hours.tz).map((z) => <option key={z}>{z}</option>)}
                    </select>
                  </label>
                </div>
                <p className="text-sm text-muted-foreground">{t("Beispiel: Bei 9 bis 17 Uhr sind 8 Stunden ein ganzer Arbeitstag.", "Example: with 9 to 17 o'clock, 8 hours are one full working day.")}</p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{t("Aus: Die Uhr läuft rund um die Uhr, auch am Wochenende.", "Off: the clock runs around the clock, weekends too.")}</p>
            )}
          </fieldset>

          {user?.admin && <button type="submit" disabled={busy} className="flex h-11 items-center gap-1.5 btn-tactile btn-action rounded-md px-5 font-semibold disabled:opacity-50">
            {busy && <Loader2 className="size-4 animate-spin" />} {t("Speichern", "Save")}
          </button>}
          </fieldset>
        </form>
      )}
    </AdminPage>
  );
}
