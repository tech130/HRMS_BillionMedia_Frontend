// AuthContext.tsx
// Holds the logged-in user's role/token and exposes login()/logout().
// Wrap your <App /> (inside <BrowserRouter>) with <AuthProvider> once.

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

const BASE_URL = import.meta.env.VITE_BASE_URL;

export type UserRole = "admin" | "employee";

interface AuthUser {
  name: string;
  email: string;
  role: UserRole;
  token: string;
  is_tl?: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const STORAGE_KEY = "task_tracker_auth";

function readStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => readStoredUser());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.token) return;
    fetch(`${BASE_URL}/api/auth/me/`, { headers: { Authorization: `Token ${user.token}` } })
      .then((response) => response.ok ? response.json() : null)
      .then((profile) => {
        if (!profile) return;
        const refreshedUser = { ...user, is_tl: Boolean(profile.is_tl) };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(refreshedUser));
        setUser(refreshedUser);
      })
      .catch(() => { /* Keep the locally stored session if profile refresh is unavailable. */ });
  }, [user?.token]);

  async function login(email: string, password: string): Promise<AuthUser> {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${BASE_URL}/api/auth/login/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || "Invalid email or password");
      }

      // Expected response shape: { token, role, name }
      const data = await res.json();

      // Fetch is_tl (and anything else /me/ knows) right after login —
      // login_view's response doesn't include it, only me_view does.
      const meRes = await fetch(`${BASE_URL}/api/auth/me/`, {
        headers: { Authorization: `Token ${data.token}` },
      });
      const me = meRes.ok ? await meRes.json() : {};

      const authUser: AuthUser = {
        name: data.name,
        email: me?.email ?? email,
        role: data.role,
        token: data.token,
        is_tl: Boolean(me?.is_tl),
      };

      localStorage.setItem(STORAGE_KEY, JSON.stringify(authUser));
      setUser(authUser);
      return authUser;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Login failed";
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    localStorage.removeItem(STORAGE_KEY);
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, error, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
