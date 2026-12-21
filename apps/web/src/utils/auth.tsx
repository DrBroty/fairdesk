import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "./api";

export interface User {
  id: string;
  username: string;
  email: string;
  /** role on the team (the server checks permissions, team.ts), null = customer */
  role: "admin" | "agent" | "viewer" | null;
  /** may open the inbox */
  team: boolean;
  /** may do everything: team, categories, canned replies, delete */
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

/** signed-in user or null (also while loading) */
export function useMaybeUser(): User | null {
  const { state } = useAuth();
  return state.status === "in" ? state.user : null;
}

