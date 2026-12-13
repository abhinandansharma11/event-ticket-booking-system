import type { RequestHandler, Response } from 'express';
import type { UserRole } from '../users/user.model';
import type { PublicUser } from './auth.service';
import type { AuthSettings } from './auth.settings';

/**
 * RED scaffolding: the interfaces the tests use. Implemented in the GREEN step.
 *
 * authenticate: accepts a valid `Authorization: Bearer <token>` header and loads the user.
 * requireRole: allows only users whose current role is one of the given roles.
 * getAuthenticatedUser: the user loaded by `authenticate`, for downstream handlers.
 */
export function authenticate(_settings: AuthSettings): RequestHandler {
  return () => {
    throw new Error('Not implemented');
  };
}

export function requireRole(..._roles: UserRole[]): RequestHandler {
  return () => {
    throw new Error('Not implemented');
  };
}

export function getAuthenticatedUser(_res: Response): PublicUser {
  throw new Error('Not implemented');
}
