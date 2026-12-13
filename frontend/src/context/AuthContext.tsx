import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { setUnauthorizedHandler } from '../services/apiClient';
import { authService } from '../services/authService';
import type { AuthUser, LoginPayload } from '../types/auth';

export const AUTH_TOKEN_STORAGE_KEY = 'evently_auth_token';
export const AUTH_USER_STORAGE_KEY = 'evently_auth_user';

export interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  login: (payload: LoginPayload) => Promise<AuthUser>;
  logout: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredSession(): { token: string | null; user: AuthUser | null } {
  try {
    // Note: sessionStorage limits persistence to the active browser tab session,
    // though like localStorage it remains readable to same-origin scripts (XSS risk)
    // compared to HttpOnly cookies.
    const token = window.sessionStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    const rawUser = window.sessionStorage.getItem(AUTH_USER_STORAGE_KEY);
    if (!token || !rawUser) {
      return { token: null, user: null };
    }
    const parsedUser = JSON.parse(rawUser) as AuthUser;
    if (!parsedUser || typeof parsedUser.id !== 'number' || !parsedUser.role) {
      return { token: null, user: null };
    }
    return { token, user: parsedUser };
  } catch {
    return { token: null, user: null };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const initialSession = useMemo(() => readStoredSession(), []);
  const [token, setToken] = useState<string | null>(initialSession.token);
  const [user, setUser] = useState<AuthUser | null>(initialSession.user);

  const clearSession = useCallback(() => {
    window.sessionStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    window.sessionStorage.removeItem(AUTH_USER_STORAGE_KEY);
    setToken(null);
    setUser(null);
  }, []);

  const logout = useCallback(() => {
    clearSession();
    navigate('/login', { replace: true });
  }, [clearSession, navigate]);

  const login = useCallback(async (payload: LoginPayload): Promise<AuthUser> => {
    const result = await authService.login({
      email: payload.email.trim().toLowerCase(),
      password: payload.password,
    });

    window.sessionStorage.setItem(AUTH_TOKEN_STORAGE_KEY, result.token);
    window.sessionStorage.setItem(AUTH_USER_STORAGE_KEY, JSON.stringify(result.user));
    setToken(result.token);
    setUser(result.user);

    return result.user;
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession();
      navigate('/login', {
        replace: true,
        state: { sessionExpiredMessage: 'Your session has expired. Please sign in again.' },
      });
    });

    return () => {
      setUnauthorizedHandler(null);
    };
  }, [clearSession, navigate]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(token && user),
      isAdmin: user?.role === 'ADMIN',
      login,
      logout,
    }),
    [user, token, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
