import { buildSession, buildToken, buildUser } from '../../../tests/helpers/auth';
import { readStoredSession, writeStoredSession } from './session-storage';
import { createSessionStore } from './session-store';

describe('createSessionStore', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts signed out when nothing is stored', () => {
    expect(createSessionStore(localStorage).getState()).toEqual({ session: null, endedBy: null });
  });

  it('restores a session saved by an earlier visit', () => {
    const saved = buildSession();
    writeStoredSession(localStorage, saved);

    expect(createSessionStore(localStorage).getState().session).toMatchObject(saved);
  });

  it('signs in, saving the session for the next visit', () => {
    const store = createSessionStore(localStorage);
    const session = buildSession({ role: 'admin' });

    store.signIn(session);

    expect(store.getState()).toEqual({
      session: { ...session, expiresAt: expect.any(Number) as number },
      endedBy: null,
    });
    expect(readStoredSession(localStorage)).toMatchObject(session);
  });

  it('refuses a token without an expiry, staying signed out', () => {
    const store = createSessionStore(localStorage);

    expect(() => store.signIn({ token: 'aaa.bbb.ccc', user: buildUser() })).toThrow();
    expect(store.getState().session).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  it.each([
    ['the user logs out', undefined, null],
    ['the session has expired', 'expired' as const, 'expired'],
  ])('signs out when %s, forgetting the saved session', (_case, reason, endedBy) => {
    const store = createSessionStore(localStorage);
    store.signIn(buildSession());

    store.signOut(reason);

    expect(store.getState()).toEqual({ session: null, endedBy });
    expect(localStorage.length).toBe(0);
  });

  it('clears the reason a previous session ended on the next sign-in', () => {
    const store = createSessionStore(localStorage);
    store.signIn(buildSession());
    store.signOut('expired');

    store.signIn(buildSession());

    expect(store.getState().endedBy).toBeNull();
  });

  it('notifies subscribers of every change until they unsubscribe', () => {
    const store = createSessionStore(localStorage);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.signIn(buildSession());
    store.signOut();
    unsubscribe();
    store.signIn(buildSession());

    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('signs out by itself when the token expires', () => {
    vi.useFakeTimers();
    const store = createSessionStore(localStorage);
    store.signIn({ token: buildToken({ expiresInSeconds: 90 }), user: buildUser() });

    vi.advanceTimersByTime(89_000);
    expect(store.getState().session).not.toBeNull();

    vi.advanceTimersByTime(1_000);
    expect(store.getState()).toEqual({ session: null, endedBy: 'expired' });
    expect(localStorage.length).toBe(0);
  });

  it('also expires a restored session on time', () => {
    vi.useFakeTimers();
    writeStoredSession(localStorage, buildSession({}, 30));
    const store = createSessionStore(localStorage);

    vi.advanceTimersByTime(30_000);

    expect(store.getState().endedBy).toBe('expired');
  });

  it('keeps a long-lived session (beyond the browser timer limit of ~24.8 days) signed in', () => {
    vi.useFakeTimers();
    const store = createSessionStore(localStorage);
    store.signIn({ token: buildToken({ expiresInSeconds: 30 * 24 * 3600 }), user: buildUser() });

    vi.advanceTimersByTime(60_000);

    expect(store.getState().session).not.toBeNull();
  });

  it('does not let an old timer sign out a newer session', () => {
    vi.useFakeTimers();
    const store = createSessionStore(localStorage);
    store.signIn({ token: buildToken({ expiresInSeconds: 60 }), user: buildUser() });
    store.signOut();
    const later = buildSession({}, 3600);
    store.signIn(later);

    vi.advanceTimersByTime(61_000);

    expect(store.getState().session).toMatchObject(later);
  });
});
