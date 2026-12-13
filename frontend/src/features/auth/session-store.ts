import { readTokenExpiry } from './jwt';
import type { LoginResult, Session } from './session';
import { clearStoredSession, readStoredSession, writeStoredSession } from './session-storage';

export interface SessionState {
  session: Session | null;
  /** Why the last session ended, when it was not the user's choice; cleared on sign-in. */
  endedBy: 'expired' | null;
}

export type SessionStore = ReturnType<typeof createSessionStore>;

/** setTimeout fires immediately for delays above this (~24.8 days), so longer waits are split. */
const MAX_TIMER_DELAY_MS = 2 ** 31 - 1;

/**
 * Holds the current session, keeps it in `storage` across visits, and ends it when its token
 * expires. React subscribes to it with useSyncExternalStore; the API client reads the token
 * from it. Every change replaces the state object, so subscribers can compare by identity.
 */
export function createSessionStore(storage: Storage, now: () => number = Date.now) {
  let state: SessionState = { session: readStoredSession(storage, now()), endedBy: null };
  const listeners = new Set<() => void>();
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;

  function setState(next: SessionState) {
    state = next;
    scheduleExpiry();
    listeners.forEach((listener) => listener());
  }

  /** Ends the current session when its token expires; any earlier timer is cancelled. */
  function scheduleExpiry() {
    clearTimeout(expiryTimer);
    const session = state.session;
    if (!session) return;

    const remaining = session.expiresAt - now();
    if (remaining <= 0) {
      signOut('expired');
      return;
    }
    // When the wait is split, this runs again and reschedules for the rest.
    expiryTimer = setTimeout(scheduleExpiry, Math.min(remaining, MAX_TIMER_DELAY_MS));
  }

  function signIn({ token, user }: LoginResult) {
    const expiresAt = readTokenExpiry(token);
    if (expiresAt === null) throw new Error('The server returned a login token without an expiry.');
    writeStoredSession(storage, { token, user });
    setState({ session: { token, user, expiresAt }, endedBy: null });
  }

  function signOut(reason?: 'expired') {
    clearStoredSession(storage);
    setState({ session: null, endedBy: reason ?? null });
  }

  scheduleExpiry();

  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    signIn,
    signOut,
  };
}
