import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, SESSION_CHANGED, type ApiError } from "./api";

export interface User {
  id: string;
  /** name the team sees */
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

const Ctx = createContext<{ state: State; reload: () => Promise<User | null>; logout: () => Promise<void> }>({
  state: { status: "loading" },
  reload: async () => null,
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>({ status: "loading" });

  const reload = useCallback(async () => {
    try {
      const { user } = await api<{ user: User | null }>("/api/me");
      setState(user ? { status: "in", user } : { status: "out" });
      return user;
    } catch (e) {
      // offline for a moment is not signed out
      setState((s) => (s.status === "in" && (e as ApiError).status === 0 ? s : { status: "out" }));
      return null;
    }
  }, []);

  const logout = useCallback(async () => {
    await api("/api/auth/logout", { json: {} }).catch(() => {});
    setState({ status: "out" });
  }, []);

  useEffect(() => {
    void reload();
    const check = () => void reload();
    window.addEventListener(SESSION_CHANGED, check);
    return () => window.removeEventListener(SESSION_CHANGED, check);
  }, [reload]);

  return <Ctx.Provider value={{ state, reload, logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

/** signed-in user or null (also while loading) */
export function useMaybeUser(): User | null {
  const { state } = useAuth();
  return state.status === "in" ? state.user : null;
}

