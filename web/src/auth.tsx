import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, SESSION_EXPIRED_EVENT, tokenStore, type Meta, type User } from './api';

interface AuthState {
  user: User | null;
  meta: Meta | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<User>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [ready, setReady] = useState(false);

  const logout = useCallback(() => {
    tokenStore.set(null);
    setUser(null);
  }, []);

  useEffect(() => {
    const restore = async () => {
      try {
        setMeta(await api<Meta>('/meta'));
        if (tokenStore.get()) {
          const res = await api<{ user: User }>('/auth/me');
          setUser(res.user);
        }
      } catch {
        tokenStore.set(null);
      } finally {
        setReady(true);
      }
    };
    void restore();
  }, []);

  useEffect(() => {
    window.addEventListener(SESSION_EXPIRED_EVENT, logout);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, logout);
  }, [logout]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api<{ token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    tokenStore.set(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  return <AuthContext.Provider value={{ user, meta, ready, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** Facility info is loaded before any page renders, so pages can rely on it. */
export function useMeta(): Meta {
  const { meta } = useAuth();
  if (!meta) throw new Error('Facility info is not loaded yet');
  return meta;
}
