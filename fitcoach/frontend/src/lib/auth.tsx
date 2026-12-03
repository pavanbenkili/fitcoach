'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, tokenStore } from './api';
import { applyTheme, type ThemeMode } from './theme';
import type { Me } from './types';

interface AuthState {
  me: Me | null;
  loading: boolean;
  signIn: (token: string) => Promise<Me | null>;
  signOut: () => void;
  refresh: () => Promise<Me | null>;
}

const AuthContext = createContext<AuthState | null>(null);

/** On login / session restore, prefer the theme stored in the database. */
function syncThemeFromUser(me: Me | null) {
  const t = me?.user?.theme;
  if (t === 'light' || t === 'dark') applyTheme(t as ThemeMode);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!tokenStore.get()) {
      setMe(null);
      return null;
    }
    try {
      const data = await api<Me>('/me');
      setMe(data);
      syncThemeFromUser(data);
      return data;
    } catch {
      setMe(null);
      return null;
    }
  }, []);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, [refresh]);

  useEffect(() => {
    const onExpired = () => setMe(null);
    window.addEventListener('fitcoach:unauthorized', onExpired);
    return () => window.removeEventListener('fitcoach:unauthorized', onExpired);
  }, []);

  const signIn = useCallback(
    async (token: string) => {
      tokenStore.set(token);
      return refresh();
    },
    [refresh],
  );

  const signOut = useCallback(() => {
    tokenStore.clear();
    setMe(null);
  }, []);

  const value = useMemo(() => ({ me, loading, signIn, signOut, refresh }), [me, loading, signIn, signOut, refresh]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
