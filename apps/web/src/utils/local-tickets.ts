// Requests without an account: the personal link (token) stays on this device so "My requests" can show them.
const KEY = "support-anfragen";

export interface LocalTicket {
  token: string;
  number: number;
  subject: string;
  at: string;
}

export function localTickets(): LocalTicket[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(list) ? list.filter((x) => x && typeof x.token === "string") : [];
  } catch {
    return [];
  }
}

export function saveLocalTicket(t: LocalTicket) {
  try {
    const list = localTickets().filter((x) => x.token !== t.token);
    localStorage.setItem(KEY, JSON.stringify([t, ...list].slice(0, 50)));
  } catch {
    /* private window: then only through the link in the mail */
  }
}

/** forget all of them (account page) */
export function forgetLocalTickets() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* does not matter */
  }
}

export function forgetLocalTicket(token: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify(localTickets().filter((x) => x.token !== token)));
  } catch {
    /* does not matter */
  }
}
