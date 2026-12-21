import { TriangleAlert, Wrench } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/utils/api";
import { t } from "@/utils/i18n";

interface Status {
  problem: boolean;
  down: string[];
  maintenance: boolean;
  incident: string | null;
  url: string;
}

// fetch once per page load (the server asks the status page at most every 2 minutes)
let cached: Promise<Status | null> | null = null;
function loadStatus() {
  cached ??= api<Status>("/api/status").catch(() => null);
  return cached;
}

/** Notice at the top if the status page shows an outage or maintenance. Otherwise nothing. */
export function StatusBanner() {
  const [s, setS] = useState<Status | null>(null);
  useEffect(() => {
    let stop = false;
    void loadStatus().then((r) => !stop && setS(r));
    return () => {
      stop = true;
    };
  }, []);
  if (!s?.problem) return null;

  const onlyMaintenance = s.maintenance && s.down.length === 0 && !s.incident;
  const Icon = onlyMaintenance ? Wrench : TriangleAlert;
  const title = onlyMaintenance
    ? t("Gerade läuft eine Wartung.", "Maintenance in progress.")
    : s.down.length > 0
      ? t(`Störung bei: ${s.down.join(", ")}.`, `Outage: ${s.down.join(", ")}.`)
      : t("Gerade gibt es eine Störung.", "There is an outage right now.");

  return (
    <div role="status" className="mx-4 mb-2 rounded-2xl bg-orange-soft sm:mx-6 lg:mx-8">
      <div className="flex w-full items-start gap-2.5 px-4 py-3 sm:px-5">
        <Icon className="mt-0.5 size-5 shrink-0 text-orange" />
        <p className="min-w-0 flex-1 text-[15px]">
          <strong className="font-semibold">{title}</strong>{" "}
          {s.incident && <span className="break-words">{/[.!?]$/.test(s.incident) ? s.incident : `${s.incident}.`} </span>}
          {t("Wir wissen Bescheid und arbeiten daran.", "We know about it and are working on it.")}{" "}
          {s.url && (
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">
              {t("Zur Statusseite", "Status page")}
            </a>
          )}
        </p>
      </div>
    </div>
  );
}
