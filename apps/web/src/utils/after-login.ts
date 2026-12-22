// Someone opens a page that needs a sign-in (e.g. from a mail): remember it and go there after signing in.
// localStorage, because the sign-in link from the mail opens in a new tab.
const KEY = "support-nach-anmeldung";
const MAX_AGE_MS = 20 * 60_000; // a bit longer than the sign-in link is valid

export function rememberTarget(path: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ path, at: Date.now() }));
  } catch {
    /* private window: then the normal start page after signing in */
  }
}

/** where to go after signing in, usable once. The team lands in the inbox, customers on their requests. */
export function takeTarget(team: boolean): string {
  const home = team ? "/admin" : "/anfragen";
  try {
    const x = JSON.parse(localStorage.getItem(KEY) || "null") as { path?: unknown; at?: unknown } | null;
    localStorage.removeItem(KEY);
    if (typeof x?.path !== "string" || typeof x.at !== "number" || Date.now() - x.at > MAX_AGE_MS) return home;
    // only our own pages, and the inbox only for the team
    return /^\/anfragen\/[\w-]+$/.test(x.path) || (team && /^\/admin(\/[\w-]+)?$/.test(x.path)) ? x.path : home;
  } catch {
    return home;
  }
}
