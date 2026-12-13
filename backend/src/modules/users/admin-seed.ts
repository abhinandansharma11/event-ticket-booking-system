import { z } from 'zod';
import { mongodbUriSchema, parseEnvironment } from '../../config/env';
import { isDuplicateKeyError } from '../../db/errors';
import { registerSchema } from '../auth/auth.schemas';
import { hashPassword } from '../auth/password';
import { UserModel } from './user.model';

export interface AdminDetails {
  name: string;
  email: string;
  password: string;
}

export interface AdminSeedConfig {
  mongodbUri: string;
  admin: AdminDetails;
}

export type SeedAdminOutcome = 'created' | 'already-exists';

/** Admin details follow exactly the same rules as self-registration. */
const adminSeedEnvSchema = z.object({
  MONGODB_URI: mongodbUriSchema,
  ADMIN_NAME: registerSchema.shape.name,
  ADMIN_EMAIL: registerSchema.shape.email,
  ADMIN_PASSWORD: registerSchema.shape.password,
});

/** Validates the seed script's environment; only the database and admin details are needed. */
export function parseAdminSeedConfig(env: Record<string, string | undefined>): AdminSeedConfig {
  const { MONGODB_URI, ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = parseEnvironment(
    adminSeedEnvSchema,
    env,
    'admin seed configuration',
  );
  return {
    mongodbUri: MONGODB_URI,
    admin: { name: ADMIN_NAME, email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  };
}

/**
 * Creates the admin account if it does not exist yet. Safe to run repeatedly, even at the same
 * time: the unique email index decides which run creates the account. An existing admin is left
 * unchanged (its password is not reset), and an existing regular user is never promoted.
 */
export async function seedAdmin({
  name,
  email,
  password,
}: AdminDetails): Promise<SeedAdminOutcome> {
  try {
    await UserModel.create({
      name,
      email,
      passwordHash: await hashPassword(password),
      role: 'admin',
    });
    return 'created';
  } catch (error) {
    if (!isDuplicateKeyError(error, 'email')) throw error;
  }

  // The model lowercases emails on save, so the lookup must match that.
  const existing = await UserModel.findOne({ email: email.trim().toLowerCase() });
  if (existing?.role === 'admin') return 'already-exists';

  throw new Error(`${email} is already registered as a regular user; it was not promoted to admin`);
}
