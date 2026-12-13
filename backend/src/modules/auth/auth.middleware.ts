import type { RequestHandler, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../errors/app-error';
import { UserModel, type UserRole } from '../users/user.model';
import { toPublicUser, type PublicUser } from './auth.service';
import type { AuthSettings } from './auth.settings';
import { verifyAccessToken } from './token';

/** Where `authenticate` stores the user for the rest of the request. */
interface AuthenticatedLocals {
  authenticatedUser?: PublicUser;
}

/** `Bearer <token>`: the scheme is case-insensitive (RFC 7235), the token one unbroken string. */
const BEARER_HEADER = /^Bearer ([^\s]+)$/i;

const invalidToken = () => new UnauthorizedError('INVALID_TOKEN', 'The access token is not valid');

/**
 * Requires a valid `Authorization: Bearer <token>` header and loads the token's user from
 * MongoDB. The stored profile, including the current role, is what downstream handlers and
 * `requireRole` see: role changes apply immediately, and a role claimed by the token is
 * never trusted on its own. Deleted users are refused even while their token is unexpired.
 */
export function authenticate(settings: AuthSettings): RequestHandler {
  return async (req, res, next) => {
    const header = req.headers.authorization;
    if (header === undefined) {
      throw new UnauthorizedError('AUTHENTICATION_REQUIRED', 'Authentication is required');
    }

    const token = BEARER_HEADER.exec(header)?.[1];
    const userId = token === undefined ? null : verifyAccessToken(token, settings);
    const user = userId === null ? null : await UserModel.findById(userId);
    if (!user) throw invalidToken();

    (res.locals as AuthenticatedLocals).authenticatedUser = toPublicUser(user);
    next();
  };
}

/** Allows the request only if the authenticated user's current role is one of `roles`. */
export function requireRole(...roles: UserRole[]): RequestHandler {
  return (_req, res, next) => {
    if (!roles.includes(getAuthenticatedUser(res).role)) throw new ForbiddenError();
    next();
  };
}

/** The user loaded by `authenticate`. Calling it on a route without `authenticate` is a bug. */
export function getAuthenticatedUser(res: Response): PublicUser {
  const user = (res.locals as AuthenticatedLocals).authenticatedUser;
  if (!user) throw new Error('getAuthenticatedUser() used on a route without authenticate()');
  return user;
}
