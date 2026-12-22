import { ArrowLeftRight, Inbox, LogOut, Menu, MessageSquareText, Palette, Tags, ThumbsUp, Timer, UserRound, Users, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { rememberTarget } from "@/utils/after-login";
import { useAuth, useMaybeUser } from "@/utils/auth";
import { t } from "@/utils/i18n";
import { cn } from "@/utils/tw";
import { SupportLogo } from "./logo";
import { Spinner, useConfig, useSignOut } from "./shell";

// Shell of the team side: menu in the support color on the left (PC) or on top (phone), work area next to it.

const items = () => [
  { to: "/admin", icon: Inbox, label: t("Postfach", "Inbox"), admin: false },
  { to: "/admin/bausteine", icon: MessageSquareText, label: t("Bausteine", "Snippets"), admin: false },
  { to: "/admin/kategorien", icon: Tags, label: t("Kategorien", "Categories"), admin: true },
  { to: "/admin/sla", icon: Timer, label: t("Fristen", "Deadlines"), admin: false },
  { to: "/admin/team", icon: Users, label: t("Team", "Team"), admin: true },
  { to: "/admin/aussehen", icon: Palette, label: t("Aussehen", "Look"), admin: true },
  { to: "/admin/artikel", icon: ThumbsUp, label: t("Feedback", "Feedback"), admin: false },
  { to: "/admin/konto", icon: UserRound, label: t("Konto", "Account"), admin: false },
];

/** /admin and /admin/<id> are both the inbox, the settings pages are not */
function useCurrent() {
  const { pathname } = useLocation();
  return items().find((i) => i.to !== "/admin" && pathname === i.to) ?? items()[0]!;
}

function Rail() {
  const user = useMaybeUser();
  const current = useCurrent();
  const signOut = useSignOut();
  const cell = "flex w-full flex-col items-center gap-1 rounded-xl px-1 py-2.5 text-[13px] font-semibold";
  return (
    <aside className="wco-header bg-desk text-desk-foreground hidden w-[6.5rem] shrink-0 flex-col items-center gap-1 overflow-y-auto px-2 py-4 lg:flex">
      <Link to="/admin" aria-label={t("Postfach", "Inbox")} className="mb-3 grid size-12 place-items-center rounded-xl bg-white">
        <SupportLogo tile className="size-8" />
      </Link>
      <nav className="w-full space-y-1">
        {items().filter((i) => !i.admin || user?.admin).map((i) => (
          <NavLink key={i.to} to={i.to} end aria-current={current.to === i.to ? "page" : undefined} className={cn(cell, current.to === i.to ? "bg-desk-foreground text-desk" : "hover:bg-desk-line")}>
            <i.icon className="size-5" /> {i.label}
          </NavLink>
        ))}
      </nav>
      <div className="flex-1" />
      <Link to="/" className={cn(cell, "text-center leading-tight hover:bg-desk-line")}>
        <ArrowLeftRight className="size-5" /> {t("Zur Nutzer-Seite", "Public side")}
      </Link>
      <button type="button" onClick={() => void signOut()} title={user?.email} className={cn(cell, "hover:bg-desk-line")}>
        <LogOut className="size-5" /> {t("Abmelden", "Sign out")}
      </button>
    </aside>
  );
}

function TopBar() {
  const user = useMaybeUser();
  const current = useCurrent();
  const signOut = useSignOut();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  const row = "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left font-semibold";
  return (
    <header className="bg-desk text-desk-foreground sticky top-0 z-30 shrink-0 pt-[env(safe-area-inset-top)] lg:hidden">
      <div className="flex items-center gap-3 px-4 py-2.5">
        <Link to="/admin" aria-label={t("Postfach", "Inbox")} className="grid size-10 place-items-center rounded-xl bg-white">
          <SupportLogo tile className="size-7" />
        </Link>
        <p className="min-w-0 flex-1 truncate text-lg font-extrabold">{current.label}</p>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex h-11 items-center gap-2 rounded-md border border-desk-muted px-3 font-semibold">
          {open ? <X className="size-5" /> : <Menu className="size-5" />} {t("Menü", "Menu")}
        </button>
      </div>
      {open && (
        <nav className="bg-desk absolute inset-x-0 top-full max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-desk-line px-3 pb-4 pt-2">
          {items().filter((i) => !i.admin || user?.admin).map((i) => (
            <Link key={i.to} to={i.to} onClick={() => setOpen(false)} className={cn(row, current.to === i.to && "bg-desk-foreground text-desk")}>
              <i.icon className="size-5" /> {i.label}
            </Link>
          ))}
          <hr className="my-2 border-desk-line" />
          <Link to="/" className={row}><ArrowLeftRight className="size-5" /> {t("Zur Nutzer-Seite", "Public side")}</Link>
          <button type="button" onClick={() => void signOut()} className={row}><LogOut className="size-5" /> {t("Abmelden", "Sign out")}</button>
          <p className="truncate px-3 pt-2 text-sm text-desk-muted">{user?.email}</p>
        </nav>
      )}
    </header>
  );
}

/** Checks the role and draws the team shell. `fill`: the page scrolls inside itself (inbox) */
export function Desk({ children, adminOnly, fill }: { children: React.ReactNode; adminOnly?: boolean; fill?: boolean }) {
  const { state } = useAuth();
  const config = useConfig();
  const { pathname } = useLocation();
  if (state.status === "loading") return <Spinner />;
  const team = state.status === "in" && state.user.team;
  // signed in, but with an address that is not on the team
  const customer = state.status === "in" && !team ? state.user.email : null;
  if (!team || (adminOnly && !state.user.admin))
    return (
      <main className="grid min-h-full place-items-center p-6">
        <div className="side-support w-full max-w-md p-8">
          <SupportLogo tile className="size-12 rounded-xl bg-white p-1.5" />
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight">{team ? t("Das dürfen nur Admins", "Admins only") : t("Hier arbeitet der Support", "This is where support works")}</h1>
          <p className="mt-2 break-words text-desk-muted">
            {team
              ? t("Bitte eine Person mit der Rolle Admin, das zu ändern.", "Ask someone with the admin role to change this.")
              : customer
              ? t(`Du bist als ${customer} angemeldet. Diese Adresse gehört nicht zum Team.`, `You are signed in as ${customer}. This address is not on the team.`)
              : t(`Melde dich mit deiner Team-Adresse an, um Anfragen an ${config?.productName ?? "uns"} zu beantworten.`, `Sign in with your team address to answer requests to ${config?.productName ?? "us"}.`)}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to={team ? "/admin" : customer ? "/anfragen" : "/anmelden"} onClick={() => state.status !== "in" && rememberTarget(pathname)} className="btn-tactile rounded-md btn-action px-5 py-2.5 font-bold">{team ? t("Zum Postfach", "To the inbox") : customer ? t("Meine Anfragen", "My requests") : t("Anmelden", "Sign in")}</Link>
            <Link to="/" className="rounded-md border border-desk-muted px-5 py-2.5 font-semibold">{t("Zur Hilfe", "To the help")}</Link>
          </div>
        </div>
      </main>
    );
  return (
    <div className={cn("flex flex-col lg:h-full lg:flex-row", fill ? "h-full" : "min-h-full")}>
      <Rail />
      <TopBar />
      <div className={cn("flex min-w-0 flex-1 flex-col lg:min-h-0", fill ? "min-h-0" : "lg:overflow-y-auto")}>{children}</div>
    </div>
  );
}
