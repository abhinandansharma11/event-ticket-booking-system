import { useSyncExternalStore } from 'react';
import { useServices } from '../../app/services-context';
import { logIn, register, type Credentials, type Registration } from './auth-api';

/** The current session and the actions that change it. */
export function useAuth() {
  const { api, session: store } = useServices();
  const { session, endedBy } = useSyncExternalStore(store.subscribe, store.getState);

  return {
    session,
    user: session?.user ?? null,
    /** Set when the last session ended without the user logging out, e.g. it expired. */
    endedBy,
    logIn: async (credentials: Credentials) => {
      store.signIn(await logIn(api, credentials));
    },
    register: (registration: Registration) => register(api, registration),
    logOut: () => store.signOut(),
  };
}
