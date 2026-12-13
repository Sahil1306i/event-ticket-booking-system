import { createContext } from 'react';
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
