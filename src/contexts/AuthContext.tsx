import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, setAuthToken } from '../services/api.ts';
import type { UserPreferences, UserProfile } from '../types/index.ts';

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updatePreferences: (prefs: Partial<UserPreferences>, name?: string) => Promise<UserProfile>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function applyTheme(themeMode: 'dark' | 'light') {
  const root = document.documentElement;
  if (themeMode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setTokenState] = useState<string | null>(null);

  useEffect(() => {
    applyTheme(user?.preferences.themeMode ?? 'dark');
  }, [user?.preferences.themeMode]);

  const setSession = useCallback((nextToken: string | null, nextUser: UserProfile | null) => {
    setAuthToken(nextToken);
    setTokenState(nextToken);
    setUser(nextUser);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.auth.login({ email, password });
      setSession(res.token, res.user);
    },
    [setSession]
  );

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const res = await api.auth.register({ name, email, password, timezone });
      setSession(res.token, res.user);
    },
    [setSession]
  );

  const logout = useCallback(async () => {
    try {
      if (token) await api.auth.logout();
    } catch {
      // ignore network error on logout
    } finally {
      setSession(null, null);
    }
  }, [setSession, token]);

  const refreshProfile = useCallback(async () => {
    if (!token) return;
    const res = await api.profile.get();
    setUser(res.user);
  }, [token]);

  const updatePreferences = useCallback(
    async (prefs: Partial<UserPreferences>, name?: string) => {
      const res = await api.profile.update({
        ...(name !== undefined ? { name } : {}),
        preferences: prefs,
      });
      setUser(res.user);
      return res.user;
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: Boolean(user && token),
        login,
        register,
        logout,
        refreshProfile,
        updatePreferences,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
