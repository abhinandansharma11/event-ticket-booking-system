import jwt from 'jsonwebtoken';
import type { UserRole } from '../users/user.model';
import type { AuthSettings } from './auth.settings';

/**
 * Signs an access token carrying only what authorisation needs: the user's id as the
 * standard `sub` claim and their role. `iat` and `exp` are added by the library. Tokens are
 * readable by anyone holding them, so no personal data goes in the payload.
 */
export function issueAccessToken(
  user: { id: string; role: UserRole },
  { jwtSecret, jwtExpiresInSeconds }: AuthSettings,
): string {
  return jwt.sign({ role: user.role }, jwtSecret, {
    algorithm: 'HS256',
    subject: user.id,
    expiresIn: jwtExpiresInSeconds,
  });
}
