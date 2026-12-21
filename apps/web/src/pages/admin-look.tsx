import { Check, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AdminPage } from "@/pages/admin-tools";
import { api } from "@/utils/api";
import { t } from "@/utils/i18n";
import { cn } from "@/utils/tw";

// Color theme for everyone (admins only). Colors: themes.css, server: themes.ts

const THEMES = () => [
  { id: "apricot", name: t("Aprikose", "Apricot"), colors: t("Aprikose, Nachtblau, Gelb", "Apricot, night blue, yellow") },
  { id: "berry", name: t("Beere", "Berry"), colors: t("Himmelblau, Beere, Gelb", "Sky blue, berry, yellow") },
  { id: "butter", name: t("Butter", "Butter"), colors: t("Buttergelb, Petrolblau, Koralle", "Butter yellow, petrol blue, coral") },
  { id: "lilac", name: t("Flieder", "Lilac"), colors: t("Flieder, Grün, Gelb", "Lilac, green, yellow") },
];

const root = document.documentElement;
const active = () => root.dataset.theme ?? "apricot";

/** Small version of the start page. data-theme on this element gives it its own colors. */
function Preview({ id }: { id: string }) {
  return (
    <span data-theme={id} aria-hidden className="grid grid-cols-[1.6fr_1fr] gap-1 rounded-xl bg-background p-2">
      <span className="flex h-28 flex-col justify-between rounded-xl rounded-bl-[0.25rem] bg-user p-3 text-user-foreground">
        <span className="text-lg font-extrabold leading-none">{t("Nutzer", "Customer")}</span>
        <span className="h-6 rounded-md bg-background" />
      </span>
      <span className="flex h-28 flex-col justify-between rounded-xl rounded-br-[0.25rem] bg-desk p-3 text-desk-foreground">
        <span className="text-lg font-extrabold leading-none">Support</span>
        <span className="btn-action h-6 rounded-md" />
      </span>
    </span>
  );
}

export function AdminLook() {
  const [saved, setSaved] = useState(active);
  const [chosen, setChosen] = useState(active);
  const [busy, setBusy] = useState(false);

  // The whole page shows the choice right away. Leaving without saving brings the saved theme back.
  useEffect(() => {
    root.dataset.theme = chosen;
    return () => void (root.dataset.theme = saved);
  }, [chosen, saved]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api("/api/admin/aussehen", { json: { theme: chosen } });
      setSaved(chosen);
      toast.success(t("Gespeichert. Alle sehen es beim nächsten Laden.", "Saved. Everyone sees it on their next page load."));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminPage adminOnly title={t("Aussehen", "Look")} intro={t("Ein Farb-Thema für alle: Hilfe-Seite, Postfach, Mails, Discord und App-Icon. Hell und dunkel sind immer dabei.", "One color theme for everything: help site, inbox, emails, Discord and app icon. Light and dark are always included.")}>
      <form onSubmit={save} className="mt-8">
        <fieldset>
          <legend className="text-2xl font-extrabold tracking-tight">{t("Farb-Thema", "Color theme")}</legend>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {THEMES().map((x) => (
              <label key={x.id} className={cn("block cursor-pointer rounded-2xl border-2 p-3 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-foreground", chosen === x.id ? "border-support" : "border-border hover:border-control-border")}>
                <Preview id={x.id} />
                <span className="mt-3 flex items-start gap-3 px-1">
                  <input type="radio" name="theme" value={x.id} checked={chosen === x.id} onChange={() => setChosen(x.id)} className="mt-1 size-5 shrink-0 accent-support outline-none" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-bold">{x.name}</span>
                    <span className="block text-[15px] text-muted-foreground">{x.colors}</span>
                  </span>
                  {saved === x.id && <span className="flex items-center gap-1 pt-0.5 text-[15px] font-semibold"><Check className="size-4" strokeWidth={3} aria-hidden /> {t("Aktiv", "Active")}</span>}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <button type="submit" disabled={busy || chosen === saved} className="btn-tactile btn-action flex h-11 items-center gap-2 rounded-md px-5 font-bold disabled:opacity-50">
            {busy && <Loader2 className="size-4 animate-spin" />} {t("Für alle übernehmen", "Apply for everyone")}
          </button>
          {chosen !== saved && <p>{t("Vorschau. Noch nicht gespeichert.", "Preview. Not saved yet.")}</p>}
        </div>
      </form>
    </AdminPage>
  );
}
