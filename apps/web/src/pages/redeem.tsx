import { Loader2, Mail } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Shell } from "@/components/shell";
import { api, getConfig, type Config } from "@/utils/api";
import { useAuth } from "@/utils/auth";
import { t } from "@/utils/i18n";
import { cn } from "@/utils/tw";

const field = "w-full rounded-md border border-control-border bg-background px-3.5 py-2.5 text-[16px] outline-none focus:border-blue";

/**
 * Sign-in for team and customers (customers then see all their requests). German + English:
 *  /anmelden           enter mail address → link by mail (or emergency access with the key)
 *  /anmelden#code=…    link from the mail → redeem the code at the server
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
    const code = hash.get("code");
    if (!code) return;
    done.current = true;
    setRedeeming(true);
    // remove the code from the address bar at once (history, sharing)
    history.replaceState(null, "", "/anmelden");
    api("/api/auth/redeem", { json: { code } })
      .then(async (u) => {
        await reload();
        navigate((u as { team?: boolean }).team ? "/admin" : "/anfragen", { replace: true });
      })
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
      await api("/api/auth/link", { json: { email } });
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
      navigate("/admin", { replace: true });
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

  const btn = "btn-tactile w-full rounded-md bg-blue px-4 py-2.5 font-semibold text-blue-foreground disabled:opacity-60";
  return (
    <Shell>
      <div className="mx-auto w-full max-w-md py-6 sm:py-14">
        <div className="rounded-xl border border-border bg-secondary p-5 sm:p-7">
          <h1 className="text-2xl font-bold tracking-tight">{t("Anmelden", "Sign in")}</h1>
          <p className="mt-2 text-[15px] text-muted-foreground">
            {t("Mit der Mail-Adresse deiner Anfrage siehst du hier alle deine Anfragen. Ohne Passwort: wir schicken dir einen Link. Noch keine Anfrage? Dann ", "With the email address of your request you see all your requests here. No password: we send you a link. No request yet? Then ")}
            <Link to="/melden" className="font-medium text-blue underline underline-offset-4">{t("melde dein Problem", "report your problem")}</Link>
            {t(", dafür brauchst du keine Anmeldung.", ", no sign-in needed for that.")}
          </p>

          {state.status === "in" ? (
            <div className="mt-5 space-y-3">
              <p>{t("Angemeldet als", "Signed in as")} <strong className="break-all">{state.user.email}</strong>.</p>
              <Link to={state.user.team ? "/admin" : "/anfragen"} className={cn(btn, "block text-center")}>{state.user.team ? t("Zum Postfach", "Go to inbox") : t("Meine Anfragen", "My requests")}</Link>
              <button type="button" onClick={() => void logout()} className="btn-outline w-full rounded-md px-4 py-2.5 font-semibold">{t("Abmelden", "Sign out")}</button>
            </div>
          ) : sent ? (
            <div className="mt-5 space-y-3">
              <div className="flex gap-3 rounded-md border border-border bg-background p-4">
                <Mail className="mt-0.5 size-5 shrink-0 text-green" />
                <p>{t("Wenn zu dieser Adresse eine Anfrage existiert, ist eine Mail mit dem Anmelde-Link unterwegs. Er gilt 15 Minuten und nur einmal.", "If there is a request for this address, an email with the sign-in link is on its way. It works for 15 minutes and only once.")}</p>
              </div>
              <button type="button" onClick={() => setSent(false)} className="text-[15px] font-medium text-blue underline underline-offset-4">{t("Andere Adresse eingeben", "Use another address")}</button>
            </div>
          ) : !useKey ? (
            <form onSubmit={requestLink} className="mt-5 space-y-3">
              <label className="block font-semibold" htmlFor="mail">{t("Mail-Adresse", "Email address")}</label>
              <input id="mail" type="email" required autoFocus autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("name@beispiel.de", "name@example.com")} className={field} />
              <button type="submit" disabled={busy} className={btn}>{busy ? t("Sende …", "Sending …") : t("Anmelde-Link senden", "Send sign-in link")}</button>
              {providers.length > 0 && (
                <div className="space-y-3 pt-2">
                  <p className="text-center text-[15px] text-muted-foreground">{t("oder", "or")}</p>
                  {providers.map((p) => (
                    // plain link: the server redirects to the provider
                    <a key={p.id} href={`/api/auth/oauth/${p.id}/start`} className="btn-outline block w-full rounded-md px-4 py-2.5 text-center font-semibold">
                      {t(`Mit ${p.name} anmelden`, `Sign in with ${p.name}`)}
                    </a>
                  ))}
                </div>
              )}
            </form>
          ) : (
            <form onSubmit={loginWithKey} className="mt-5 space-y-3">
              <label className="block font-semibold" htmlFor="key">{t("Notzugang: Schlüssel", "Emergency access: key")}</label>
              <input id="key" type="password" required autoFocus autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} className={field} />
              <button type="submit" disabled={busy} className={btn}>{busy ? t("Prüfe …", "Checking …") : t("Anmelden", "Sign in")}</button>
            </form>
          )}

          {error && <p role="alert" className="mt-4 rounded-md border border-red bg-background p-3 font-semibold text-red">{error}</p>}

          {state.status !== "in" && !sent && (
            <button type="button" onClick={() => { setUseKey((v) => !v); setError(null); }} className="mt-5 block text-[15px] font-medium text-blue underline underline-offset-4">
              {useKey ? t("Lieber Link per Mail", "Use an email link instead") : t("Team-Notzugang mit Schlüssel", "Team emergency access with key")}
            </button>
          )}
        </div>
        <Link to="/" className="mt-4 inline-block text-[15px] text-muted-foreground underline underline-offset-4">{t("Zur Startseite", "Back to start")}</Link>
      </div>
    </Shell>
  );
}
