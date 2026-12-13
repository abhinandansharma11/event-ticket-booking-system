import { createSessionStore, type SessionStore } from '../features/auth/session-store';
import { createApiClient, type ApiClient } from '../lib/api/client';

/** The app's long-lived collaborators, created once and shared through AppProviders. */
export interface AppServices {
  api: ApiClient;
  session: SessionStore;
}

/**
 * Wires the API client to the session: every request carries the current token, and a
 * request whose token the API rejects ends the session as expired.
 */
export function createAppServices({
  apiBaseUrl,
  storage,
}: {
  apiBaseUrl: string;
  storage: Storage;
}): AppServices {
  const session = createSessionStore(storage);
  const api = createApiClient({
    baseUrl: apiBaseUrl,
    getToken: () => session.getState().session?.token ?? null,
    onUnauthorized: () => session.signOut('expired'),
  });
  return { api, session };
}
