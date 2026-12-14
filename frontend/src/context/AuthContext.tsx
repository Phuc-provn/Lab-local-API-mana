import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  authApi,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
} from '../lib/api';
import type { AuthConfig, User, UserRole } from '../types/api';

interface AuthContextValue {
  user: User | null;
  authConfig: AuthConfig | null;
  loading: boolean;
  isAdmin: boolean;
  isManagerOrAdmin: boolean;
  loginWithGoogle: (credential: string) => Promise<void>;
  loginWithDevRole: (role: UserRole) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      return;
    }
    try {
      const me = await authApi.me();
      setUser(me);
    } catch {
      setStoredToken(null);
      setUser(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const cfg = await authApi.getConfig();
        if (active) setAuthConfig(cfg);
      } catch {
        // Fallback to build-time Vite env if backend unreachable during initial render
        if (active) {
          setAuthConfig({
            google_client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID || '',
            allowed_domains: [],
            dev_auth_enabled: false,
          });
        }
      }

      if (getStoredToken()) {
        try {
          const me = await authApi.me();
          if (active) setUser(me);
        } catch {
          setStoredToken(null);
          if (active) setUser(null);
        }
      }
      if (active) setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, []);

  const loginWithGoogle = useCallback(async (credential: string) => {
    const res = await authApi.googleLogin(credential);
    setStoredToken(res.access_token);
    setUser(res.user);
  }, []);

  const loginWithDevRole = useCallback(async (role: UserRole) => {
    const res = await authApi.devLogin(role);
    setStoredToken(res.access_token);
    setUser(res.user);
  }, []);

  const isAdmin = user?.role === 'admin';
  const isManagerOrAdmin = user?.role === 'admin' || user?.role === 'manager';

  return (
    <AuthContext.Provider
      value={{
        user,
        authConfig,
        loading,
        isAdmin,
        isManagerOrAdmin,
        loginWithGoogle,
        loginWithDevRole,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
