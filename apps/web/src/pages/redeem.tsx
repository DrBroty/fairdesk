import { Loader2, Mail } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Shell } from "@/components/shell";
import { api, getConfig, type Config } from "@/utils/api";
import { useAuth } from "@/utils/auth";
import { cn } from "@/utils/tw";

const field = "w-full rounded-md border border-control-border bg-background px-3.5 py-2.5 text-[16px] outline-none focus:border-blue";

/**
 * Anmelden für Support-Mitarbeiter (nur Deutsch, Kunden brauchen kein Konto):
 *  /anmelden           Mail-Adresse eingeben → Link per Mail (oder Notzugang mit Schlüssel)
 *  /anmelden#code=…    Link aus der Mail → Code beim Server einlösen
 *  /anmelden#fehler=…  zurück von Google/GitHub/OIDC ohne Erfolg (api.ts)
 */
const OAUTH_ERRORS: Record<string, string> = {
  abgelehnt: "Anmeldung abgebrochen.",
  ungueltig: "Die Anmeldung ist abgelaufen. Bitte noch einmal versuchen.",
  "keine-mail": "Der Anbieter hat keine bestätigte Mail-Adresse geschickt.",
  "kein-zugang": "Zu dieser Mail-Adresse gibt es noch keine Anfrage und keinen Team-Zugang.",
  "zu-viele": "Zu viele Versuche. Bitte in einer Stunde noch einmal.",
  fehler: "Der Anbieter ist gerade nicht erreichbar. Bitte später noch einmal.",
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
    document.title = "Anmelden · Support";
    if (done.current) return;
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const fehler = hash.get("fehler");
    if (fehler) {
      history.replaceState(null, "", "/anmelden");
      setError(OAUTH_ERRORS[fehler] ?? OAUTH_ERRORS.fehler!);
      return;
    }
    const code = hash.get("code");
    if (!code) return;
    done.current = true;
    setRedeeming(true);
    // Code sofort aus der Adresszeile (Verlauf, Teilen)
    history.replaceState(null, "", "/anmelden");
    api("/api/auth/redeem", { json: { code } })
      .then(async (u) => {
        await reload();
        navigate((u as { admin?: boolean }).admin ? "/admin" : "/anfragen", { replace: true });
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
      toast.success("Angemeldet.");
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
          <p className="text-muted-foreground">Anmelden …</p>
        </div>
      </Shell>
    );

  const btn = "btn-tactile w-full rounded-md bg-blue px-4 py-2.5 font-semibold text-blue-foreground disabled:opacity-60";
  return (
    <Shell>
      <div className="mx-auto w-full max-w-md py-6 sm:py-14">
        <div className="rounded-xl border border-border bg-secondary p-5 sm:p-7">
          <h1 className="text-2xl font-bold tracking-tight">Anmelden</h1>
          <p className="mt-2 text-[15px] text-muted-foreground">Mit der Mail-Adresse deiner Anfrage siehst du hier alle deine Anfragen. Ohne Passwort: wir schicken dir einen Link. Noch keine Anfrage? Dann <Link to="/melden" className="font-medium text-blue underline underline-offset-4">melde dein Problem</Link>, dafür brauchst du keine Anmeldung.</p>

          {state.status === "in" ? (
            <div className="mt-5 space-y-3">
              <p>Angemeldet als <strong className="break-all">{state.user.email}</strong>.</p>
              <Link to={state.user.admin ? "/admin" : "/anfragen"} className={cn(btn, "block text-center")}>{state.user.admin ? "Zum Postfach" : "Meine Anfragen"}</Link>
              <button type="button" onClick={() => void logout()} className="btn-outline w-full rounded-md px-4 py-2.5 font-semibold">Abmelden</button>
            </div>
          ) : sent ? (
            <div className="mt-5 space-y-3">
              <div className="flex gap-3 rounded-md border border-border bg-background p-4">
                <Mail className="mt-0.5 size-5 shrink-0 text-green" />
                <p>Wenn zu dieser Adresse eine Anfrage existiert, ist eine Mail mit dem Anmelde-Link unterwegs. Er gilt 15 Minuten und nur einmal.</p>
              </div>
              <button type="button" onClick={() => setSent(false)} className="text-[15px] font-medium text-blue underline underline-offset-4">Andere Adresse eingeben</button>
            </div>
          ) : !useKey ? (
            <form onSubmit={requestLink} className="mt-5 space-y-3">
              <label className="block font-semibold" htmlFor="mail">Mail-Adresse</label>
              <input id="mail" type="email" required autoFocus autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@beispiel.de" className={field} />
              <button type="submit" disabled={busy} className={btn}>{busy ? "Sende …" : "Anmelde-Link senden"}</button>
              {providers.length > 0 && (
                <div className="space-y-3 pt-2">
                  <p className="text-center text-[15px] text-muted-foreground">oder</p>
                  {providers.map((p) => (
                    // normaler Link: der Server leitet zum Anbieter weiter
                    <a key={p.id} href={`/api/auth/oauth/${p.id}/start`} className="btn-outline block w-full rounded-md px-4 py-2.5 text-center font-semibold">
                      Mit {p.name} anmelden
                    </a>
                  ))}
                </div>
              )}
            </form>
          ) : (
            <form onSubmit={loginWithKey} className="mt-5 space-y-3">
              <label className="block font-semibold" htmlFor="key">Notzugang: Schlüssel</label>
              <input id="key" type="password" required autoFocus autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} className={field} />
              <button type="submit" disabled={busy} className={btn}>{busy ? "Prüfe …" : "Anmelden"}</button>
            </form>
          )}

          {error && <p role="alert" className="mt-4 rounded-md border border-red bg-background p-3 font-semibold text-red">{error}</p>}

          {state.status !== "in" && !sent && (
            <button type="button" onClick={() => { setUseKey((v) => !v); setError(null); }} className="mt-5 block text-[15px] font-medium text-blue underline underline-offset-4">
              {useKey ? "Lieber Link per Mail" : "Team-Notzugang mit Schlüssel"}
            </button>
          )}
        </div>
        <Link to="/" className="mt-4 inline-block text-[15px] text-muted-foreground underline underline-offset-4">Zur Startseite</Link>
      </div>
    </Shell>
  );
}
