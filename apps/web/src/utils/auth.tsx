import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "./api";

export interface User {
  id: string;
  username: string;
  email: string;
  /** Rolle im Team (Rechte prüft der Server, team.ts), null = Kunde */
  role: "admin" | "agent" | "viewer" | null;
  /** darf ins Postfach */
  team: boolean;
  /** darf alles: Team, Kategorien, Textbausteine, löschen */
  admin: boolean;
}

type State = { status: "loading" } | { status: "out" } | { status: "in"; user: User };

const Ctx = createContext<{ state: State; reload: () => Promise<void>; logout: () => Promise<void> }>({
  state: { status: "loading" },
  reload: async () => {},
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>({ status: "loading" });

  const reload = useCallback(async () => {
    try {
      const { user } = await api<{ user: User | null }>("/api/me");
      setState(user ? { status: "in", user } : { status: "out" });
    } catch {
      setState({ status: "out" });
    }
  }, []);

  const logout = useCallback(async () => {
    await api("/api/auth/logout", { json: {} }).catch(() => {});
    setState({ status: "out" });
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return <Ctx.Provider value={{ state, reload, logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

/** angemeldeter Nutzer oder null (auch während des Ladens) */
export function useMaybeUser(): User | null {
  const { state } = useAuth();
  return state.status === "in" ? state.user : null;
}

