import { apiRequest } from './apiClient';
import type {
  LoginPayload,
  LoginResponseData,
  RegisterPayload,
  RegisterResponseData,
} from '../types/auth';

export const authService = {
  login(payload: LoginPayload): Promise<LoginResponseData> {
    return apiRequest<LoginResponseData>('/auth/login', {
      method: 'POST',
      body: payload,
      skipUnauthorizedHandler: true,
    });
  },

  register(payload: RegisterPayload): Promise<RegisterResponseData> {
    return apiRequest<RegisterResponseData>('/auth/register', {
      method: 'POST',
      body: payload,
      skipUnauthorizedHandler: true,
    });
  },
};
