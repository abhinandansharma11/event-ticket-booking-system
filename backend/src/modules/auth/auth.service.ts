import { ConflictError, UnauthorizedError } from '../../errors/app-error';
import { UserModel, type UserRole } from '../users/user.model';
import type { LoginInput, RegisterInput } from './auth.schemas';
import type { AuthSettings } from './auth.settings';
import { hashPassword, verifyPassword } from './password';
import { issueAccessToken } from './token';

const DUPLICATE_KEY_ERROR = 11000;

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface LoginResult {
  token: string;
  user: PublicUser;
}

export async function registerUser({ name, email, password }: RegisterInput): Promise<PublicUser> {
  const passwordHash = await hashPassword(password);

  try {
    // No "does the email exist?" pre-check: the unique index rejects duplicates atomically,
    // including two registrations that arrive at the same moment.
    const user = await UserModel.create({ name, email, passwordHash });
    return toPublicUser(user);
  } catch (error) {
    if (isDuplicateKeyError(error, 'email')) {
      throw new ConflictError(
        'EMAIL_ALREADY_REGISTERED',
        'An account with this email already exists',
      );
    }
    throw error;
  }
}

export async function loginUser(
  { email, password }: LoginInput,
  settings: AuthSettings,
): Promise<LoginResult> {
  const user = await UserModel.findOne({ email }).select('+passwordHash');

  // Verified even when the account does not exist (against a dummy hash), and answered with
  // the same error either way, so neither the response nor its timing reveals registered emails.
  const passwordMatches = await verifyPassword(password, user?.passwordHash);
  if (!user || !passwordMatches) {
    throw new UnauthorizedError('INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const publicUser = toPublicUser(user);
  return { token: issueAccessToken(publicUser, settings), user: publicUser };
}

/** The only user fields that ever leave the API or reach route handlers. */
export function toPublicUser(user: {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}): PublicUser {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

/** True when MongoDB rejected a write because of the unique index on the given field. */
function isDuplicateKeyError(error: unknown, field: string): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, keyPattern } = error as { code?: unknown; keyPattern?: Record<string, unknown> };
  return code === DUPLICATE_KEY_ERROR && keyPattern !== undefined && field in keyPattern;
}
