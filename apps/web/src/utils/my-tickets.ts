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

/**
 * All requests this person can open here. Signed in: everything for their address.
 * Otherwise: the personal links saved on this device, with their current status. null = loading.
 */
export function useMyTickets() {
  const { state } = useAuth();
  const [list, setList] = useState<MyTicket[] | null>(null);
  const [failed, setFailed] = useState(false);
  const mode = state.status;

  useEffect(() => {
    if (mode === "loading") return;
    let stop = false;
    async function load() {
      if (mode === "in") {
        const r = await api<{ tickets: { id: string; number: number; subject: string; status: Status; updatedAt: string }[] }>("/api/meine/anfragen");
        return r.tickets.map((x) => ({ key: x.id, to: `/anfragen/${x.id}`, number: x.number, subject: x.subject, at: x.updatedAt, status: x.status }));
      }
      const local = localTickets();
      if (!local.length) return [];
      const r = await api<{ tickets: ({ number: number; subject: string; status: Status; updatedAt: string } | null)[] }>("/api/anfrage/stand", { json: { tokens: local.map((l) => l.token) } });
      // null = deleted by support, nothing to open any more
      return local.flatMap((l, i) => {
        const s = r.tickets[i];
        return s ? [{ key: l.token, to: `/anfrage#${l.token}`, number: s.number, subject: s.subject, at: s.updatedAt, status: s.status }] : [];
      });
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
