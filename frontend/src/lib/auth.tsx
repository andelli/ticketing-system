import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, clearSession, getStoredUser, getToken, setSession } from './api';
import type { User } from './types';

interface AuthState {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  demoLogin: (email: string) => Promise<User>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => getStoredUser<User>());
  const [token, setToken] = useState<string | null>(() => getToken());
  const [loading, setLoading] = useState<boolean>(() => !!getToken());

  useEffect(() => {
    const t = getToken();
    if (!t) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    api
      .get<{ user: User }>('/api/auth/me')
      .then((res) => {
        if (!cancelled) {
          setUser(res.user);
          setSession(t, res.user);
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearSession();
          setUser(null);
          setToken(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const value = useMemo<AuthState>(() => {
    const apply = (res: { token: string; user: User }) => {
      setSession(res.token, res.user);
      setUser(res.user);
      setToken(res.token);
      return res.user;
    };
    return {
      user,
      token,
      loading,
      login: async (email, password) =>
        apply(await api.post<{ token: string; user: User }>('/api/auth/login', { email, password })),
      demoLogin: async (email) =>
        apply(await api.post<{ token: string; user: User }>('/api/auth/demo-login', { email })),
      logout: () => {
        clearSession();
        setUser(null);
        setToken(null);
      },
    };
  }, [user, token, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
