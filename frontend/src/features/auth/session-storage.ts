import { readTokenExpiry } from './jwt';
import { USER_ROLES, type LoginResult, type Session, type User } from './session';

/**
 * Where the session is kept between visits. localStorage keeps the user logged in across
 * reloads and tabs; the trade-offs and safeguards are described in the README's security notes.
 */
const STORAGE_KEY = 'event-ticket-booking.session';

/**
 * The saved session, or null when there is none. Anything that is not a well-formed,
 * unexpired session (tampered with, left by an older version, or simply expired) is removed.
 */
export function readStoredSession(storage: Storage, now = Date.now()): Session | null {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) return null;

  const session = parseSession(raw);
  if (session && session.expiresAt > now) return session;

  clearStoredSession(storage);
  return null;
}

export function writeStoredSession(storage: Storage, { token, user }: LoginResult): void {
  storage.setItem(STORAGE_KEY, JSON.stringify({ token, user }));
}

export function clearStoredSession(storage: Storage): void {
  storage.removeItem(STORAGE_KEY);
}

function parseSession(raw: string): Session | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;

  const { token, user } = data as { token?: unknown; user?: unknown };
  if (typeof token !== 'string' || !isUser(user)) return null;
  const expiresAt = readTokenExpiry(token);
  if (expiresAt === null) return null;

  const { id, name, email, role } = user;
  return { token, user: { id, name, email, role }, expiresAt };
}

function isUser(value: unknown): value is User {
  if (typeof value !== 'object' || value === null) return false;
  const { id, name, email, role } = value as Record<string, unknown>;
  return (
    typeof id === 'string' &&
    typeof name === 'string' &&
    typeof email === 'string' &&
    USER_ROLES.includes(role as User['role'])
  );
}
