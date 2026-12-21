import { ChevronRight, Inbox, MessageSquarePlus } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Shell, Spinner } from "@/components/shell";
import { StatusBadge, type Status } from "@/components/status-badge";
import { api } from "@/utils/api";
import { useAuth } from "@/utils/auth";
import { shortDate } from "@/utils/date";
import { t } from "@/utils/i18n";
import { localTickets } from "@/utils/local-tickets";

interface Item { id: string; number: number; subject: string; status: Status; updatedAt: string }

/** Angemeldet: alle Anfragen mit der eigenen Mail-Adresse. Sonst: Anfragen von diesem Gerät (persönlicher Link aus der Mail). */
export default function Requests() {
  const { state } = useAuth();
  const local = localTickets();
  const [items, setItems] = useState<Item[] | null>(null);
  const loggedIn = state.status === "in";

  useEffect(() => {
    document.title = `${t("Meine Anfragen", "My requests")} · Support`;
  }, []);

  useEffect(() => {
    if (!loggedIn) return;
    api<{ tickets: Item[] }>("/api/meine/anfragen").then((r) => setItems(r.tickets)).catch(() => setItems([]));
  }, [loggedIn]);

  if (state.status === "loading" || (loggedIn && !items)) return <Shell><Spinner /></Shell>;

  const rows = loggedIn
    ? items!.map((i) => ({ key: i.id, to: `/anfragen/${i.id}`, subject: i.subject, number: i.number, at: i.updatedAt, status: i.status as Status | null }))
    : local.map((l) => ({ key: l.token, to: `/anfrage#${l.token}`, subject: l.subject, number: l.number, at: l.at, status: null as Status | null }));

  return (
    <Shell>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">{t("Meine Anfragen", "My requests")}</h1>
        <Link to="/melden" className="flex items-center gap-1.5 btn-secondary rounded-md px-4 py-2 font-semibold">
          <MessageSquarePlus className="size-4" /> {t("Neue Anfrage", "New request")}
        </Link>
      </div>

      {!loggedIn && (
        <p className="mt-3 text-muted-foreground">
          {t("Hier siehst du nur Anfragen von diesem Gerät. ", "Here you only see requests from this device. ")}
          <Link to="/anmelden" className="font-medium text-blue underline underline-offset-4">{t("Anmelden", "Sign in")}</Link>
          {t(", um alle Anfragen deiner Mail-Adresse zu sehen.", " to see all requests of your email address.")}
        </p>
      )}

      {rows.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-border p-8 text-center">
          <Inbox className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-2 font-semibold">{loggedIn ? t("Keine Anfragen zu dieser Adresse.", "No requests for this address.") : t("Noch keine Anfragen auf diesem Gerät.", "No requests on this device yet.")}</p>
          <p className="mt-1 text-muted-foreground">{t("Wenn etwas nicht geht: einfach melden.", "If something doesn't work: just report it.")}</p>
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-border overflow-hidden rounded-xl border border-border">
          {rows.map((l) => (
            <li key={l.key}>
              <Link to={l.to} className="flex items-center gap-3 px-4 py-3.5 hover:bg-secondary">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{l.subject}</span>
                  <span className="block text-sm text-muted-foreground">#{l.number} · {shortDate(l.at)}</span>
                </span>
                {l.status && <StatusBadge status={l.status} />}
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}
