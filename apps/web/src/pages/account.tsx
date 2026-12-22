import { Loader2, LogOut, MessageSquarePlus } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { toast } from "sonner";
import { ask } from "@/components/confirm";
import { Shell, Spinner, useSignOut } from "@/components/shell";
import { AdminPage } from "@/pages/admin-tools";
import { api } from "@/utils/api";
import { useAuth, type User } from "@/utils/auth";
import { LANG, setLang, t } from "@/utils/i18n";
import { forgetLocalTickets, localTickets } from "@/utils/local-tickets";
import { ROLES } from "@/utils/roles";

// Account: who am I here, what do I see and get, where am I signed in.
// /konto for people who ask (also without signing in), /admin/konto for the team.

const outline = "btn-outline inline-flex h-11 items-center gap-2 rounded-md px-4 font-semibold";

/** one topic: name on the left, content on the right (below each other on phones) */
function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-x-8 gap-y-2 border-t border-border py-6 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <h2 className="text-lg font-bold">{title}</h2>
      <div className="min-w-0 space-y-3">{children}</div>
    </section>
  );
}

function Language() {
  return (
    <Row title={t("Sprache", "Language")}>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("Sprache", "Language")}>
        {([["de", "Deutsch"], ["en", "English"]] as const).map(([id, name]) => (
          <button key={id} type="button" lang={id} aria-pressed={LANG === id} onClick={() => LANG !== id && setLang(id)} className={LANG === id ? "h-11 rounded-md bg-support px-4 font-semibold text-support-foreground" : outline}>
            {name}
          </button>
        ))}
      </div>
      <p className="text-[15px] text-muted-foreground">{t("Gilt auf diesem Gerät.", "Applies to this device.")}</p>
    </Row>
  );
}

/** Personal links saved in this browser. They work without signing in, so people on shared computers need a way to remove them. */
function OnThisDevice() {
  const [n, setN] = useState(() => localTickets().length);
  if (!n) return null;
  async function forget() {
    const ok = await ask({
      title: t("Anfragen auf diesem Gerät vergessen?", "Forget the requests on this device?"),
      text: t("Die Anfragen selbst bleiben. Du öffnest sie dann über den Link in unserer Mail oder nach dem Anmelden.", "The requests themselves stay. You open them with the link in our email or after signing in."),
      confirmLabel: t("Vergessen", "Forget"),
      cancelLabel: t("Abbrechen", "Cancel"),
    });
    if (!ok) return;
    forgetLocalTickets();
    setN(0);
    toast.success(t("Dieses Gerät hat die Anfragen vergessen.", "This device forgot the requests."));
  }
  return (
    <Row title={t("Auf diesem Gerät", "On this device")}>
      <p>
        {n === 1 ? t("1 Anfrage ist hier gemerkt.", "1 request is saved here.") : t(`${n} Anfragen sind hier gemerkt.`, `${n} requests are saved here.`)}{" "}
        {t("Wer dieses Gerät benutzt, kann sie ohne Anmeldung öffnen.", "Anyone who uses this device can open them without signing in.")}
      </p>
      <button type="button" onClick={() => void forget()} className={outline}>{t("Auf diesem Gerät vergessen", "Forget on this device")}</button>
    </Row>
  );
}

function TeamName({ saved, onSaved }: { saved: string; onSaved: () => Promise<unknown> }) {
  const [name, setName] = useState(saved);
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api("/api/konto", { method: "PATCH", json: { name } });
      await onSaved();
      toast.success(t("Gespeichert.", "Saved."));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Row title={t("Name im Team", "Name on the team")}>
      <form onSubmit={save} className="flex max-w-lg flex-wrap gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" aria-label={t("Name im Team", "Name on the team")} className="field h-11 min-w-0 flex-1 basis-48" />
        <button type="submit" disabled={busy || name.trim() === saved} className="btn-tactile btn-action flex h-11 items-center gap-2 rounded-md px-5 font-bold disabled:opacity-50">
          {busy && <Loader2 className="size-4 animate-spin" />} {t("Speichern", "Save")}
        </button>
      </form>
      <p className="text-[15px] text-muted-foreground">{t("Steht im Postfach an deinen Antworten und Notizen. Nutzer sehen nur „Support“.", "Shown on your answers and notes in the inbox. Customers only see “Support”.")}</p>
    </Row>
  );
}

function SignedIn({ user }: { user: User }) {
  const { reload } = useAuth();
  const signOut = useSignOut();
  const [devices, setDevices] = useState<number | null>(null);
  const [name, setName] = useState(user.username);
  const role = ROLES.find((r) => r.id === user.role);

  const load = () =>
    api<{ devices: number; name: string }>("/api/konto").then((k) => {
      setDevices(k.devices);
      setName(k.name);
    });
  useEffect(() => {
    load().catch((e: Error) => toast.error(e.message));
  }, []);

  async function signOutOthers() {
    try {
      await api("/api/konto/andere-abmelden", { json: {} });
      toast.success(t("Alle anderen Geräte sind abgemeldet.", "All other devices are signed out."));
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <>
      <Row title={t("Angemeldet als", "Signed in as")}>
        <p className="break-all text-lg font-bold">{user.email}</p>
        {role ? (
          <p>{t("Rolle", "Role")} <strong>{role.name()}</strong>: {role.can()}.</p>
        ) : (
          <>
            <p>{t("Du siehst alle Anfragen zu dieser Mail-Adresse, egal von welchem Gerät.", "You see all requests for this email address, from any device.")}</p>
            <Link to="/anfragen" className={outline}>{t("Meine Anfragen", "My requests")}</Link>
          </>
        )}
      </Row>
      {role && <TeamName key={name} saved={name} onSaved={() => Promise.all([load(), reload()])} />}
      <Row title={t("Mails an dich", "Emails to you")}>
        <p>
          {!role
            ? t("Die Bestätigung deiner Anfrage, unsere Antworten und der Anmelde-Link. Sonst nichts.", "The confirmation of your request, our answers and the sign-in link. Nothing else.")
            : role.id === "viewer"
              ? t("Keine. Mit der Rolle Lesen schaust du selbst ins Postfach.", "None. With the read only role you check the inbox yourself.")
              : t("Bei neuen Anfragen, bei Nachrichten von Nutzern und wenn etwas zu lange liegt.", "For new requests, for messages from customers and when something waits too long.")}
        </p>
      </Row>
      <Row title={t("Geräte", "Devices")}>
        <p>{devices === null ? t("Lädt …", "Loading …") : devices === 1 ? t("Du bist nur auf diesem Gerät angemeldet.", "You are signed in on this device only.") : t(`Du bist auf ${devices} Geräten oder Browsern angemeldet.`, `You are signed in on ${devices} devices or browsers.`)}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void signOut()} className={outline}><LogOut className="size-4" /> {t("Abmelden", "Sign out")}</button>
          {(devices ?? 1) > 1 && <button type="button" onClick={() => void signOutOthers()} className={outline}>{t("Alle anderen Geräte abmelden", "Sign out all other devices")}</button>}
        </div>
      </Row>
    </>
  );
}

/** /konto */
export default function Account() {
  const { state } = useAuth();
  useEffect(() => {
    document.title = `${t("Konto", "Account")} · Support`;
  }, []);
  if (state.status === "in" && state.user.team) return <Navigate to="/admin/konto" replace />;
  return (
    <Shell className="max-w-[56rem]">
      <h1 className="pb-8 pt-4 text-5xl font-extrabold leading-[0.95] tracking-[-0.035em] sm:text-6xl">{t("Konto", "Account")}</h1>
      {state.status === "loading" ? (
        <Spinner />
      ) : state.status === "in" ? (
        <SignedIn user={state.user} />
      ) : (
        <Row title={t("Nicht angemeldet", "Not signed in")}>
          <p>{t("Mit deiner Mail-Adresse siehst du alle deine Anfragen auf jedem Gerät. Ein Passwort gibt es nicht.", "With your email address you see all your requests on any device. There is no password.")}</p>
          <div className="flex flex-wrap gap-2">
            <Link to="/anmelden" className="btn-tactile btn-action inline-flex h-11 items-center rounded-md px-5 font-bold">{t("Anmelden", "Sign in")}</Link>
            <Link to="/melden" className={outline}><MessageSquarePlus className="size-4" /> {t("Problem melden", "Report a problem")}</Link>
          </div>
        </Row>
      )}
      <OnThisDevice />
      <Language />
    </Shell>
  );
}

/** /admin/konto */
export function TeamAccount() {
  const { state } = useAuth();
  return (
    <AdminPage title={t("Konto", "Account")}>
      <div className="mt-8">
        {state.status === "in" && <SignedIn user={state.user} />}
        <OnThisDevice />
        <Language />
      </div>
    </AdminPage>
  );
}
