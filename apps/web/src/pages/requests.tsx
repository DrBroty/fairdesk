import { Check, MessageSquarePlus } from "lucide-react";
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Shell, Spinner } from "@/components/shell";
import { useMaybeUser } from "@/utils/auth";
import { shortDate } from "@/utils/date";
import { t } from "@/utils/i18n";
import { useMyTickets, type MyTicket } from "@/utils/my-tickets";
import { cn } from "@/utils/tw";

function Rows({ rows, line }: { rows: MyTicket[]; line: string }) {
  return (
    <ul className={cn("mt-5 divide-y border-t", line)}>
      {rows.map((r) => (
        <li key={r.key}>
          <Link to={r.to} className="group block py-4">
            <span className="block text-xl font-bold leading-snug underline-offset-4 group-hover:underline">{r.subject}</span>
            <span className="mt-1 block text-[15px] tabular-nums">#{r.number}, {shortDate(r.at)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Own requests, sorted by whose turn it is: left yours, right ours (same sides as everywhere) */
export default function Requests() {
  const { list, failed, signedIn } = useMyTickets();
  const user = useMaybeUser();

  useEffect(() => {
    document.title = `${t("Meine Anfragen", "My requests")} · Support`;
  }, []);

  const by = (s: MyTicket["status"]) => (list ?? []).filter((x) => x.status === s);
  const yours = by("answered");
  const ours = by("open");
  const done = by("closed");

  return (
    <Shell className="max-w-[78rem]">
      <div className="flex flex-wrap items-end justify-between gap-4 pt-4">
        <h1 className="text-5xl font-extrabold leading-[0.95] tracking-[-0.035em] sm:text-6xl">{t("Meine Anfragen", "My requests")}</h1>
        {!!list?.length && (
          <Link to="/melden" className="btn-outline flex h-11 items-center gap-2 rounded-md px-4 font-semibold">
            <MessageSquarePlus className="size-4.5" /> {t("Neue Anfrage", "New request")}
          </Link>
        )}
      </div>
      {user && (
        <p className="mt-4 max-w-[65ch] text-lg text-muted-foreground">
          {t("Alle Anfragen zu ", "All requests for ")}<strong className="break-all text-foreground">{user.email}</strong>{t(" und die von diesem Gerät.", " and the ones from this device.")}
        </p>
      )}
      {!signedIn && (
        <p className="mt-4 max-w-[65ch] text-lg text-muted-foreground">
          {t("Hier stehen nur Anfragen von diesem Gerät. ", "This only shows requests from this device. ")}
          <Link to="/anmelden" className="font-semibold text-support underline underline-offset-4">{t("Mit deiner Mail-Adresse anmelden", "Sign in with your email address")}</Link>
          {t(" zeigt alle.", " to see all of them.")}
        </p>
      )}

      {list === null && !failed ? (
        <Spinner />
      ) : failed && !list?.length ? (
        <p role="alert" className="mt-8 rounded-2xl bg-orange-soft p-6 text-lg font-semibold">{t("Der Stand deiner Anfragen lässt sich gerade nicht laden. Wir versuchen es alle 30 Sekunden noch einmal.", "Your requests can't be loaded right now. We try again every 30 seconds.")}</p>
      ) : !list?.length ? (
        <div className="side-user mt-8 p-8 sm:p-12">
          <p className="text-3xl font-extrabold tracking-tight">{signedIn ? t("Zu deiner Adresse gibt es keine Anfrage", "No request for your address") : t("Von diesem Gerät kam noch keine Anfrage", "No request from this device yet")}</p>
          <p className="mt-2 text-lg text-user-muted">{t("Geht etwas nicht? Schreib uns, wir antworten per Mail.", "Something not working? Write to us, we answer by email.")}</p>
          <Link to="/melden" className="btn-tactile btn-action mt-7 inline-flex h-13 items-center gap-2.5 rounded-md px-6 text-lg font-bold">
            <MessageSquarePlus className="size-5" /> {t("Problem melden", "Report a problem")}
          </Link>
        </div>
      ) : (
        <>
          <div className="mt-8 grid items-start gap-2 md:grid-cols-2">
            <section className="side-user p-6 sm:p-8">
              <h2 className="flex items-baseline justify-between gap-3 text-3xl font-extrabold tracking-tight">{t("Du bist dran", "Your turn")} <span className="tabular-nums">{yours.length}</span></h2>
              {yours.length ? <Rows rows={yours} line="divide-user-foreground/20 border-user-foreground/20" /> : <p className="mt-3 text-user-muted">{t("Gerade nichts zu tun.", "Nothing to do right now.")}</p>}
            </section>
            <section className="side-support p-6 sm:p-8">
              <h2 className="flex items-baseline justify-between gap-3 text-3xl font-extrabold tracking-tight">{t("Wir sind dran", "Our turn")} <span className="tabular-nums">{ours.length}</span></h2>
              {ours.length ? <Rows rows={ours} line="divide-desk-line border-desk-line" /> : <p className="mt-3 text-desk-muted">{t("Wir schulden dir gerade keine Antwort.", "We don't owe you an answer right now.")}</p>}
            </section>
          </div>
          {done.length > 0 && (
            <section className="mt-12">
              <h2 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight"><Check className="size-5" strokeWidth={3} /> {t("Erledigt", "Done")}</h2>
              <Rows rows={done} line="divide-border border-border" />
            </section>
          )}
        </>
      )}
    </Shell>
  );
}
