import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import type { Admin } from "../types";

interface AuthContextValue {
  admin: Admin | null;
  token: string | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState(() => localStorage.getItem("menucloud_token"));
  const [admin, setAdmin] = useState<Admin | null>(() => {
    const value = localStorage.getItem("menucloud_admin");
    if (!value) return null;
    try {
      const parsed = JSON.parse(value) as Partial<Admin>;
      if (typeof parsed.id === "string" && typeof parsed.email === "string" &&
        (parsed.role === "SUPER_ADMIN" || parsed.role === "OWNER" || parsed.role === "TEAM_MEMBER")) {
        return { id: parsed.id, email: parsed.email, role: parsed.role, displayName: parsed.displayName };
      }
    } catch { /* Corrupted cached identity is replaced after session verification. */ }
    localStorage.removeItem("menucloud_admin");
    return null;
  });
  const [ready, setReady] = useState(() => !localStorage.getItem("menucloud_token"));

  useEffect(() => {
    const handleUnauthorized = () => {
      setToken(null);
      setAdmin(null);
      setReady(true);
    };
    window.addEventListener("menucloud:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("menucloud:unauthorized", handleUnauthorized);
  }, []);

  useEffect(() => {
    if (!token) { setReady(true); return; }
    let active = true;
    api.get<{ admin: Admin }>("/auth/session")
      .then(({ data }) => {
        if (!active) return;
        localStorage.setItem("menucloud_admin", JSON.stringify(data.admin));
        setAdmin(data.admin);
      })
      .catch(() => {
        if (!active) return;
      })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  async function login(email: string, password: string) {
    const { data } = await api.post<{ accessToken: string; admin: Admin }>("/auth/session", { email, password });
    localStorage.setItem("menucloud_token", data.accessToken);
    localStorage.setItem("menucloud_admin", JSON.stringify(data.admin));
    setToken(data.accessToken);
    setAdmin(data.admin);
    setReady(true);
  }

  async function logout() {
    try { await api.delete("/auth/session"); } finally {
      localStorage.removeItem("menucloud_token");
      localStorage.removeItem("menucloud_admin");
      setToken(null);
      setAdmin(null);
      setReady(true);
    }
  }

  return <AuthContext.Provider value={{ admin, token, ready, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
