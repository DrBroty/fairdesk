import { Activity, LifeBuoy, LogOut, MessageSquarePlus } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { getConfig, type Config } from "@/utils/api";
import { useAuth, useMaybeUser } from "@/utils/auth";
import { LANG, setLang, t } from "@/utils/i18n";
import { cn } from "@/utils/tw";
import { BuildId } from "./build-id";
import { SupportLogo } from "./logo";
import { StatusBanner } from "./status-banner";

export function useConfig() {
  const [config, setConfig] = useState<Config | null>(null);
  useEffect(() => {
    getConfig().then(setConfig).catch(() => {});
  }, []);
  return config;
}

function UserBar() {
  const user = useMaybeUser()!;
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  async function out() {
    setBusy(true);
    await logout();
    toast.success("Abgemeldet.");
    navigate("/", { replace: true });
    setBusy(false);
  }
  return (
    <div className="flex shrink-0 items-center gap-2">
      <span className="hidden max-w-[14rem] truncate text-sm text-muted-foreground lg:inline" title={user.email}>{user.email}</span>
      <button type="button" onClick={() => void out()} disabled={busy} aria-label={t("Abmelden", "Sign out")} className="btn-outline flex items-center gap-1.5 rounded-md px-3 py-2 text-[15px] font-semibold disabled:opacity-60">
        <LogOut className="size-4" />
        <span className="hidden sm:inline">{t("Abmelden", "Sign out")}</span>
      </button>
    </div>
  );
}

const navLink = ({ isActive }: { isActive: boolean }) =>
  cn("rounded-md px-3 py-1.5 text-[15px] font-medium transition-colors hover:bg-secondary", isActive ? "bg-secondary text-foreground" : "text-muted-foreground");

export function Header() {
  const { state } = useAuth();
  const user = state.status === "in" ? state.user : null;
  return (
    <header className="wco-header sticky top-0 z-20 border-b border-border bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="wco-bar flex w-full items-center gap-2 px-3 py-2 sm:px-6 lg:px-10">
        <Link to="/" className="mr-1 flex shrink-0 items-center gap-2 rounded-lg py-1 pr-1" aria-label={t("Support Startseite", "Support home")}>
          <SupportLogo className="size-8" />
          <span className="text-lg font-bold tracking-tight">Support</span>
        </Link>
        <nav className="hidden items-center gap-1 md:flex">
          <NavLink to="/" end className={navLink}>{t("Hilfe", "Help")}</NavLink>
          <NavLink to="/anfragen" className={navLink}>{t("Meine Anfragen", "My requests")}</NavLink>
          {user?.admin && <NavLink to="/admin" className={navLink}>{t("Postfach", "Inbox")}</NavLink>}
        </nav>
        <div className="flex-1" />
        <Link
          to="/melden"
          aria-label={t("Problem melden", "Report a problem")}
          className="flex shrink-0 items-center gap-1.5 btn-tactile rounded-md bg-blue px-3.5 py-2 text-[15px] font-semibold text-blue-foreground"
        >
          <MessageSquarePlus className="size-4.5" />
          <span className="hidden sm:inline">{t("Problem melden", "Report a problem")}</span>
          <span className="hidden min-[360px]:inline sm:hidden">{t("Melden", "Report")}</span>
        </Link>
        {user ? <UserBar /> : (
          <Link to="/anmelden" className="btn-outline shrink-0 rounded-md px-3 py-2 text-[15px] font-semibold">{t("Anmelden", "Sign in")}</Link>
        )}
      </div>
    </header>
  );
}

export function Footer() {
  const config = useConfig();
  const link = "hover:text-foreground hover:underline underline-offset-4";
  return (
    <footer className="mt-16 border-t border-border pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 text-sm text-muted-foreground">
      <div className="flex w-full flex-wrap items-center gap-x-5 gap-y-2 px-4 sm:px-6 lg:px-10">
        {config?.statusUrl && (
          <a href={config.statusUrl} target="_blank" rel="noopener noreferrer" className={cn(link, "flex items-center gap-1.5")}>
            <Activity className="size-4" /> {t("Status der Dienste", "Service status")}
          </a>
        )}
        {config?.imprintUrl && <a href={config.imprintUrl} className={link}>{t("Impressum", "Imprint")}</a>}
        {config?.privacyUrl && <a href={config.privacyUrl} className={link}>{t("Datenschutz", "Privacy")}</a>}
        {config?.sourceUrl && <a href={config.sourceUrl} target="_blank" rel="noopener noreferrer" className={link}>{t("Quellcode", "Source code")}</a>}
        <button type="button" onClick={() => setLang(LANG === "de" ? "en" : "de")} className={link}>
          {LANG === "de" ? "English" : "Deutsch"}
        </button>
        <Link to="/anmelden" className={link}>{t("Anmelden", "Sign in")}</Link>
        <div className="flex-1" />
        <BuildId className="-ml-1" />
      </div>
    </footer>
  );
}

/** Seite mit Kopf- und Fußzeile */
export function Shell({ children }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-full flex-col">
      <Header />
      <StatusBanner />
      <main className={"w-full flex-1 px-4 pt-6 sm:px-6 lg:px-10"}>{children}</main>
      <Footer />
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground" role="status">
      <LifeBuoy className="size-5 animate-spin" />
      <span>{label ?? t("Lädt …", "Loading …")}</span>
    </div>
  );
}
