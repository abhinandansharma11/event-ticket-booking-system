import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { USER_ROLES, type UserRole } from '../users/user.model';
import type { AuthSettings } from './auth.settings';

const ALGORITHM = 'HS256';

/** The claims every access token must carry; anything else signed with our secret is refused. */
const accessTokenClaims = z.object({
  sub: z.string().regex(/^[0-9a-f]{24}$/i),
  role: z.enum(USER_ROLES),
});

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
    algorithm: ALGORITHM,
    subject: user.id,
    expiresIn: jwtExpiresInSeconds,
  });
}

/**
 * Returns the user id of a valid access token, or null when the token is not one we issued
 * and still honour: bad signature, other algorithm (including "none"), expired, or missing
 * or malformed claims. The reason is deliberately not reported.
 */
export function verifyAccessToken(token: string, { jwtSecret }: AuthSettings): string | null {
  let payload: unknown;
  try {
    payload = jwt.verify(token, jwtSecret, { algorithms: [ALGORITHM] });
  } catch (error) {
    // Covers TokenExpiredError and NotBeforeError, which extend JsonWebTokenError.
    if (error instanceof jwt.JsonWebTokenError) return null;
    throw error;
  }

  const claims = accessTokenClaims.safeParse(payload);
  return claims.success ? claims.data.sub : null;
}
