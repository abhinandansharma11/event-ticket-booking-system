import type { Session, User } from '../../src/features/auth/session';

const NAMES = ['Asha Verma', 'Mateo Ruiz', 'Lena Fischer', 'Kwame Mensah', 'Yui Tanaka'];

const base64Url = (value: object) =>
  btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/** A random 24-character hex id, like the MongoDB ids the API returns. */
export const buildId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

/** A user as the API returns it; override any field for a case. */
export function buildUser(overrides: Partial<User> = {}): User {
  return {
    id: buildId(),
    name: NAMES[Math.floor(Math.random() * NAMES.length)]!,
    email: `user-${crypto.randomUUID().slice(0, 8)}@example.test`,
    role: 'user',
    ...overrides,
  };
}

/**
 * A token in JWT format whose payload expires `expiresInSeconds` from now. The signature is
 * random: the frontend never verifies tokens (only the API can); it only reads the expiry.
 */
export function buildToken({
  expiresInSeconds = 3600,
  payload = {},
}: { expiresInSeconds?: number; payload?: Record<string, unknown> } = {}): string {
  const issuedAt = Math.floor(Date.now() / 1000);
  return [
    base64Url({ alg: 'HS256', typ: 'JWT' }),
    base64Url({ sub: buildId(), iat: issuedAt, exp: issuedAt + expiresInSeconds, ...payload }),
    crypto.randomUUID().replace(/-/g, ''),
  ].join('.');
}

/** A login response, as POST /api/auth/login returns it. */
export function buildSession(
  user: Partial<User> = {},
  expiresInSeconds = 3600,
): Pick<Session, 'token' | 'user'> {
  return { token: buildToken({ expiresInSeconds }), user: buildUser(user) };
}
