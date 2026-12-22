import { useEffect, useState } from "react";
import type { Status } from "@/components/turn";
import { api } from "./api";
import { useAuth } from "./auth";
import { localTickets } from "./local-tickets";

export interface MyTicket {
  key: string;
  to: string;
  number: number;
  subject: string;
  at: string;
  status: Status;
}
interface Row {
  id: string;
  number: number;
  subject: string;
  status: Status;
  updatedAt: string;
}

/** requests behind the personal links saved on this device, with their current status */
async function onThisDevice(): Promise<(Row & { token: string })[]> {
  const local = localTickets();
  if (!local.length) return [];
  const r = await api<{ tickets: (Row | null)[] }>("/api/anfrage/stand", { json: { tokens: local.map((l) => l.token) } });
  // null = deleted by support, nothing to open any more
  return local.flatMap((l, i) => (r.tickets[i] ? [{ ...r.tickets[i], token: l.token }] : []));
}

/** personal link of a request, if this device knows it */
export const localTokenOf = async (id: string) => (await onThisDevice()).find((x) => x.id === id)?.token ?? null;

/**
 * All requests this person can open here: the ones saved on this device and, signed in, everything for their address.
 * null = loading.
 */
export function useMyTickets() {
  const { state } = useAuth();
  const [list, setList] = useState<MyTicket[] | null>(null);
  const [failed, setFailed] = useState(false);
  const mode = state.status;

  useEffect(() => {
    if (mode === "loading") return;
    let stop = false;
    // after signing out nothing of the account stays visible
    setList(null);
    async function load() {
      const [mine, device] = await Promise.all([mode === "in" ? api<{ tickets: Row[] }>("/api/meine/anfragen").then((r) => r.tickets) : [], onThisDevice()]);
      const known = new Set(mine.map((x) => x.id));
      const item = (x: Row, to: string): MyTicket => ({ key: x.id, to, number: x.number, subject: x.subject, at: x.updatedAt, status: x.status });
      return [...mine.map((x) => item(x, `/anfragen/${x.id}`)), ...device.filter((x) => !known.has(x.id)).map((x) => item(x, `/anfrage#${x.token}`))];
    }
    const run = () =>
      load().then(
        (l) => {
          if (stop) return;
          setFailed(false);
          setList(l.sort((a, b) => b.at.localeCompare(a.at)));
        },
        () => !stop && setFailed(true),
      );
    void run();
    const timer = setInterval(() => document.visibilityState === "visible" && void run(), 30_000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [mode]);

  return { list, failed, signedIn: mode === "in" };
}
