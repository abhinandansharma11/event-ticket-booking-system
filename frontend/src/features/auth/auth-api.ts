import type { ApiClient } from '../../lib/api/client';
import type { LoginResult, User } from './session';

export interface Credentials {
  email: string;
  password: string;
}

export interface Registration extends Credentials {
  name: string;
}

export const logIn = (api: ApiClient, credentials: Credentials) =>
  api.post<LoginResult>('/api/auth/login', credentials);

export const register = (api: ApiClient, registration: Registration) =>
  api.post<{ user: User }>('/api/auth/register', registration);
