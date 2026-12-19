// Anfragen ohne Konto: der persönliche Link (Token) bleibt auf diesem Gerät, damit „Meine Anfragen“ sie zeigt.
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
    /* privat: dann nur über den Link aus der Mail */
  }
}

export function forgetLocalTicket(token: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify(localTickets().filter((x) => x.token !== token)));
  } catch {
    /* egal */
  }
}
