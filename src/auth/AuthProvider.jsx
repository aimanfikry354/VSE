// One sign-in for everyone. The session (token + account) is kept in localStorage so a reload
// doesn't sign you out; on start-up it is re-checked with GET /api/auth/me.
import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { AuthContext } from "./AuthContext";

const STORAGE_KEY = "vse_session";

function loadSession() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function saveSession(session) {
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage unavailable — the session just won't survive a reload
  }
}

export default function AuthProvider({ children }) {
  const [session, setSession] = useState(loadSession);
  const [status, setStatus] = useState(() => (loadSession()?.token ? "checking" : "ready"));

  const apply = useCallback((next) => {
    saveSession(next);
    setSession(next);
  }, []);

  // Confirm a saved session is still valid (token not expired, account still active)
  useEffect(() => {
    const token = loadSession()?.token;
    if (!token) return;
    let cancelled = false;
    api
      .get("/auth/me", { token })
      .then(({ user }) => {
        if (cancelled) return;
        apply({ token, user });
        setStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        // Only sign out when the server says the session is invalid — not when it's just unreachable
        if (err.status === 401 || err.status === 403) apply(null);
        setStatus("ready");
      });
    return () => {
      cancelled = true;
    };
  }, [apply]);

  const login = useCallback(
    async (email, password) => {
      const next = await api.post("/auth/login", { email: email.trim(), password });
      apply(next);
      return next.user;
    },
    [apply]
  );

  const register = useCallback(
    async (details) => {
      const next = await api.post("/auth/register", details);
      apply(next);
      return next.user;
    },
    [apply]
  );

  // "Continue with Google": `credential` is the ID token from Google's button; the API checks it with Google
  const loginWithGoogle = useCallback(
    async (credential) => {
      const next = await api.post("/auth/google", { credential });
      apply(next);
      return next.user;
    },
    [apply]
  );

  const logout = useCallback(() => apply(null), [apply]);

  // After a profile update
  const setUser = useCallback((user) => apply(session ? { ...session, user } : null), [apply, session]);

  return (
    <AuthContext.Provider value={{ user: session?.user ?? null, token: session?.token ?? null, status, login, loginWithGoogle, register, logout, setUser }}>
      {children}
    </AuthContext.Provider>
  );
}
