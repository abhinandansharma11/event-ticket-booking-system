import { randomBytes } from 'node:crypto';
import type { AuthSettings } from '../../../src/modules/auth/auth.settings';

const ONE_HOUR_IN_SECONDS = 60 * 60;

/** A random, test-only signing secret: tests never use a real or shared secret. */
export const generateJwtSecret = () => randomBytes(48).toString('base64url');

export function buildAuthSettings(overrides: Partial<AuthSettings> = {}): AuthSettings {
  return {
    jwtSecret: generateJwtSecret(),
    jwtExpiresInSeconds: ONE_HOUR_IN_SECONDS,
    ...overrides,
  };
}
