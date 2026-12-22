import { Loader2, Mail } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Shell } from "@/components/shell";
import { api, getConfig, type Config } from "@/utils/api";
import { takeTarget } from "@/utils/after-login";
import { useAuth } from "@/utils/auth";
import { LANG, t } from "@/utils/i18n";

/**
 * Sign-in for team and customers (customers then see all their requests). German + English:
 *  /anmelden           enter mail address → link by mail (or emergency access with the key)
 *  /anmelden#code=…    link from the mail → redeem the code at the server
 *  /anmelden#angemeldet back from Google/GitHub/OIDC, signed in
 *  /anmelden#fehler=…  back from Google/GitHub/OIDC without success (api.ts)
 */
const OAUTH_ERRORS: Record<string, () => string> = {
  abgelehnt: () => t("Anmeldung abgebrochen.", "Sign-in cancelled."),
  ungueltig: () => t("Die Anmeldung ist abgelaufen. Bitte noch einmal versuchen.", "The sign-in expired. Please try again."),
  "keine-mail": () => t("Der Anbieter hat keine bestätigte Mail-Adresse geschickt.", "The provider did not send a verified email address."),
  "kein-zugang": () => t("Zu dieser Mail-Adresse gibt es noch keine Anfrage und keinen Team-Zugang.", "There is no request and no team access for this email address yet."),
  "zu-viele": () => t("Zu viele Versuche. Bitte in einer Stunde noch einmal.", "Too many attempts. Please try again in an hour."),
  fehler: () => t("Der Anbieter ist gerade nicht erreichbar. Bitte später noch einmal.", "The provider is not reachable right now. Please try again later."),
};

export default function Redeem() {
  const navigate = useNavigate();
  const { reload, state, logout } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [redeeming, setRedeeming] = useState(false);
  const [email, setEmail] = useState("");
  const [key, setKey] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [useKey, setUseKey] = useState(false);
  const done = useRef(false);
  const [providers, setProviders] = useState<Config["loginProviders"]>([]);

  useEffect(() => {
    getConfig().then((c) => setProviders(c.loginProviders ?? []), () => {});
  }, []);

  useEffect(() => {
    document.title = t("Anmelden · Support", "Sign in · Support");
    if (done.current) return;
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const fehler = hash.get("fehler");
    if (fehler) {
      history.replaceState(null, "", "/anmelden");
      setError((OAUTH_ERRORS[fehler] ?? OAUTH_ERRORS.fehler!)());
      return;
    }
    const finish = async () => {
      const u = await reload();
      navigate(takeTarget(!!u?.team), { replace: true });
    };
    if (hash.has("angemeldet")) {
      done.current = true;
      setRedeeming(true);
      void finish();
      return;
    }
    const code = hash.get("code");
    if (!code) return;
    done.current = true;
    setRedeeming(true);
    // remove the code from the address bar at once (history, sharing)
    history.replaceState(null, "", "/anmelden");
    api("/api/auth/redeem", { json: { code } })
      .then(finish)
      .catch((e: Error) => {
        setError(e.message);
        setRedeeming(false);
      });
  }, [navigate, reload]);

  async function requestLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/link", { json: { email, lang: LANG } });
      setSent(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function loginWithKey(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/schluessel", { json: { key } });
      await reload();
      toast.success(t("Angemeldet.", "Signed in."));
      navigate(takeTarget(true), { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (redeeming)
    return (
      <Shell>
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
          <p className="text-muted-foreground">{t("Anmelden …", "Signing in …")}</p>
        </div>
      </Shell>
    );

  const btn = "btn-tactile btn-action flex h-13 w-full items-center justify-center rounded-md px-5 text-lg font-bold disabled:opacity-60";
  return (
    <Shell className="max-w-[78rem]">
      <div className="grid items-stretch gap-2 lg:grid-cols-2">
        <section className="side-user p-6 sm:p-10 lg:p-12">
          <h1 className="text-5xl font-extrabold leading-[0.95] tracking-[-0.035em] sm:text-6xl">{t("Anmelden", "Sign in")}</h1>
          <p className="mt-4 text-lg text-user-muted">{t("Ohne Passwort, mit der Mail-Adresse deiner Anfrage.", "No password, just the email address of your request.")}</p>

          {state.status === "in" ? (
            <div className="mt-8 space-y-4">
              <p>{t("Angemeldet als", "Signed in as")} <strong className="break-all">{state.user.email}</strong>.</p>
              <Link to={state.user.team ? "/admin" : "/anfragen"} className={btn}>{state.user.team ? t("Zum Postfach", "Go to inbox") : t("Meine Anfragen", "My requests")}</Link>
              <button type="button" onClick={() => void logout()} className="btn-outline h-13 w-full rounded-md px-4 font-semibold">{t("Abmelden", "Sign out")}</button>
            </div>
          ) : sent ? (
            <div className="mt-8 space-y-4">
              <div className="flex gap-3 rounded-xl bg-background p-5 text-foreground">
                <Mail className="mt-0.5 size-5 shrink-0 text-green" />
                <p>{t("Wenn zu dieser Adresse eine Anfrage existiert, ist eine Mail mit dem Anmelde-Link unterwegs. Er gilt 15 Minuten und nur einmal.", "If there is a request for this address, an email with the sign-in link is on its way. It works for 15 minutes and only once.")}</p>
              </div>
              <button type="button" onClick={() => setSent(false)} className="font-semibold underline underline-offset-4">{t("Andere Adresse eingeben", "Use another address")}</button>
            </div>
          ) : !useKey ? (
            <form onSubmit={requestLink} className="mt-8 space-y-4">
              <label className="block text-lg font-bold" htmlFor="mail">{t("Mail-Adresse", "Email address")}</label>
              <input id="mail" type="email" required autoFocus autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("name@beispiel.de", "name@example.com")} className="field h-13 text-lg" />
              <button type="submit" disabled={busy} className={btn}>{busy ? t("Sende …", "Sending …") : t("Anmelde-Link senden", "Send sign-in link")}</button>
              {providers.length > 0 && (
                <div className="space-y-3 pt-2">
                  <p className="text-center">{t("oder", "or")}</p>
                  {providers.map((p) => (
                    // plain link: the server redirects to the provider
                    <a key={p.id} href={`/api/auth/oauth/${p.id}/start`} className="btn-outline flex h-13 w-full items-center justify-center rounded-md px-4 font-semibold">
                      {t(`Mit ${p.name} anmelden`, `Sign in with ${p.name}`)}
                    </a>
                  ))}
                </div>
              )}
            </form>
          ) : (
            <form onSubmit={loginWithKey} className="mt-8 space-y-4">
              <label className="block text-lg font-bold" htmlFor="key">{t("Notzugang: Schlüssel", "Emergency access: key")}</label>
              <input id="key" type="password" required autoFocus autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} className="field h-13 text-lg" />
              <button type="submit" disabled={busy} className={btn}>{busy ? t("Prüfe …", "Checking …") : t("Anmelden", "Sign in")}</button>
            </form>
          )}

          {error && <p role="alert" className="mt-4 rounded-xl border-2 border-red bg-background p-4 font-semibold text-red">{error}</p>}

        </section>

        <section className="side-support flex flex-col p-6 sm:p-10 lg:p-12">
          <h2 className="text-3xl font-extrabold tracking-tight">{t("So geht es weiter", "What happens next")}</h2>
          <ol className="mt-5 space-y-4 text-lg">
            {[
              t("Du bekommst eine Mail mit einem Link.", "You get an email with a link."),
              t("Du öffnest den Link innerhalb von 15 Minuten.", "You open the link within 15 minutes."),
              t("Du siehst alle deine Anfragen. Das Team landet im Postfach.", "You see all your requests. The team lands in the inbox."),
            ].map((x, i) => (
              <li key={i} className="flex gap-4"><span className="w-4 shrink-0 font-extrabold tabular-nums">{i + 1}</span> {x}</li>
            ))}
          </ol>
          <div className="min-h-10 flex-1" />
          <p className="text-desk-muted">
            {t("Noch keine Anfrage? ", "No request yet? ")}
            <Link to="/melden" className="font-semibold text-desk-foreground underline underline-offset-4">{t("Problem melden", "Report a problem")}</Link>
            {t(" geht ohne Anmeldung.", " works without signing in.")}
          </p>
          {state.status !== "in" && !sent && (
            <button type="button" onClick={() => { setUseKey((v) => !v); setError(null); }} className="mt-3 self-start font-semibold underline underline-offset-4">
              {useKey ? t("Lieber Link per Mail", "Use an email link instead") : t("Team: mit Notfall-Schlüssel anmelden", "Team: sign in with the emergency key")}
            </button>
          )}
        </section>
      </div>
    </Shell>
  );
}
