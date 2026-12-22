import { Activity, Inbox, LifeBuoy, MessageSquarePlus, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { getConfig, type Config } from "@/utils/api";
import { useAuth } from "@/utils/auth";
import { LANG, setLang, t } from "@/utils/i18n";
import { cn } from "@/utils/tw";
import { BuildId } from "./build-id";
import { SupportLogo } from "./logo";
import { StatusBanner } from "./status-banner";

// Shell of the public side (people who ask). The team side has its own: desk.tsx

export function useConfig() {
  const [config, setConfig] = useState<Config | null>(null);
  useEffect(() => {
    getConfig().then(setConfig).catch(() => {});
  }, []);
  return config;
}

/** Sign out and go to `to` */
export function useSignOut(to = "/") {
  const { logout } = useAuth();
  const navigate = useNavigate();
  return async () => {
    await logout();
    toast.success(t("Abgemeldet.", "Signed out."));
    navigate(to, { replace: true });
  };
}

const navLink = ({ isActive }: { isActive: boolean }) =>
  cn("rounded-lg px-3 py-2 text-base font-semibold underline-offset-[6px] hover:underline", isActive && "underline decoration-user-strong decoration-[3px]");

export function Header() {
  const { state } = useAuth();
  const config = useConfig();
  const user = state.status === "in" ? state.user : null;
  return (
    <header className="wco-header sticky top-0 z-20 bg-background pt-[env(safe-area-inset-top)]">
      <div className="wco-bar mx-auto flex w-full max-w-[90rem] items-center gap-1 px-4 py-3 sm:px-6 lg:px-8">
        <Link to="/" className="mr-2 flex min-w-0 items-center gap-2.5 rounded-lg py-1 pr-2" aria-label={t("Support Startseite", "Support home")}>
          <SupportLogo className="size-9 shrink-0" />
          <span className="truncate text-xl font-extrabold tracking-tight">{config?.productName || "Support"}</span>
        </Link>
        <nav className="hidden items-center md:flex">
          <NavLink to="/" end className={navLink}>{t("Hilfe", "Help")}</NavLink>
          <NavLink to="/anfragen" className={navLink}>{t("Meine Anfragen", "My requests")}</NavLink>
        </nav>
        <div className="flex-1" />
        {user?.team && (
          <Link to="/admin" className="btn-outline mr-1 flex h-11 shrink-0 items-center gap-2 rounded-md px-3 font-semibold" aria-label={t("Zum Postfach", "To the inbox")}>
            <Inbox className="size-4.5" /> <span className="hidden sm:inline">{t("Postfach", "Inbox")}</span>
          </Link>
        )}
        {user ? (
          // phones: in the bar at the bottom
          <Link to="/konto" title={user.email} className="btn-outline mr-1 hidden h-11 shrink-0 items-center gap-2 rounded-md px-3 font-semibold md:flex">
            <UserRound className="size-4.5" /> {t("Konto", "Account")}
          </Link>
        ) : (
          <NavLink to="/anmelden" className={(a) => cn(navLink(a), "hidden md:block")}>{t("Anmelden", "Sign in")}</NavLink>
        )}
        <Link to="/melden" className="btn-tactile btn-action flex h-11 shrink-0 items-center gap-2 rounded-md px-4 font-bold">
          <MessageSquarePlus className="size-4.5" />
          <span className="hidden sm:inline">{t("Problem melden", "Report a problem")}</span>
          <span className="sm:hidden">{t("Melden", "Report")}</span>
        </Link>
      </div>
    </header>
  );
}

/** Phones: the places people need at any time, always within reach of the thumb */
function MobileNav() {
  const { state } = useAuth();
  const item = ({ isActive }: { isActive: boolean }) =>
    cn("flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[13px] font-semibold", isActive ? "bg-user text-user-foreground" : "text-muted-foreground");
  return (
    <nav className="sticky bottom-0 z-20 flex gap-1 border-t border-border bg-background px-3 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 md:hidden">
      <NavLink to="/" end className={item}><LifeBuoy className="size-5" /> {t("Hilfe", "Help")}</NavLink>
      <NavLink to="/anfragen" className={item}><Inbox className="size-5" /> {t("Anfragen", "Requests")}</NavLink>
      <NavLink to={state.status === "in" ? "/konto" : "/anmelden"} className={item}><UserRound className="size-5" /> {state.status === "in" ? t("Konto", "Account") : t("Anmelden", "Sign in")}</NavLink>
    </nav>
  );
}

export function Footer() {
  const config = useConfig();
  const { state } = useAuth();
  const link = "font-medium underline-offset-4 hover:text-foreground hover:underline";
  return (
    <footer className="mx-auto mt-20 w-full max-w-[90rem] px-4 pb-6 text-[15px] text-muted-foreground sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-border pt-6">
        {config?.statusUrl && (
          <a href={config.statusUrl} target="_blank" rel="noopener noreferrer" className={cn(link, "flex items-center gap-1.5")}>
            <Activity className="size-4" /> {t("Status der Dienste", "Service status")}
          </a>
        )}
        {config?.imprintUrl && <a href={config.imprintUrl} className={link}>{t("Impressum", "Imprint")}</a>}
        {config?.privacyUrl && <a href={config.privacyUrl} className={link}>{t("Datenschutz", "Privacy")}</a>}
        {config?.sourceUrl && <a href={config.sourceUrl} target="_blank" rel="noopener noreferrer" className={link}>{t("Quellcode", "Source code")}</a>}
        <Link to="/konto" className={link}>{t("Konto", "Account")}</Link>
        <button type="button" onClick={() => setLang(LANG === "de" ? "en" : "de")} className={link}>
          {LANG === "de" ? "English" : "Deutsch"}
        </button>
        <BuildId className="sm:ml-auto" />
      </div>
    </footer>
  );
}

/** Page with header and footer. `className` sets the width of the content, every page has its own layout. */
export function Shell({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className="flex min-h-full flex-col">
      <Header />
      <StatusBanner />
      <main className={cn("mx-auto w-full max-w-[90rem] flex-1 px-4 pt-4 sm:px-6 lg:px-8", className)}>{children}</main>
      <Footer />
      <MobileNav />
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
