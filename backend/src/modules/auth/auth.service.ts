import bcrypt from 'bcryptjs';
import { ConflictError } from '../../errors/app-error';
import { UserModel, type UserRole } from '../users/user.model';
import type { RegisterInput } from './register.schema';

/** bcrypt work factor: each +1 doubles the cost of hashing, and of brute-forcing a leaked hash. */
const BCRYPT_COST = 12;
const DUPLICATE_KEY_ERROR = 11000;

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export async function registerUser({ name, email, password }: RegisterInput): Promise<PublicUser> {
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

  try {
    // No "does the email exist?" pre-check: the unique index rejects duplicates atomically,
    // including two registrations that arrive at the same moment.
    const user = await UserModel.create({ name, email, passwordHash });
    return { id: user.id, name: user.name, email: user.email, role: user.role };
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

/** True when MongoDB rejected a write because of the unique index on the given field. */
function isDuplicateKeyError(error: unknown, field: string): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, keyPattern } = error as { code?: unknown; keyPattern?: Record<string, unknown> };
  return code === DUPLICATE_KEY_ERROR && keyPattern !== undefined && field in keyPattern;
}
