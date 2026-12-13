export const USER_ROLES = ['user', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** The logged-in user, as the API returns it. */
export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

/** A logged-in session: the API's access token, its user, and when the token expires. */
export interface Session {
  token: string;
  user: User;
  /** When the token expires, in milliseconds since the epoch (read from the token itself). */
  expiresAt: number;
}

/** What POST /api/auth/login returns. */
export type LoginResult = Pick<Session, 'token' | 'user'>;
