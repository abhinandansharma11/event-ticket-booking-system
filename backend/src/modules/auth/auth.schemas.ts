import { z } from 'zod';
import { fitsBcryptLimit, MAX_PASSWORD_BYTES } from './password';

const MIN_PASSWORD_LENGTH = 8;

const requiredString = () =>
  z.string({ error: (issue) => (issue.input === undefined ? 'is required' : 'must be a string') });

/** Emails are compared case-insensitively, so they are trimmed and lowercased before use. */
const email = () =>
  requiredString().trim().toLowerCase().pipe(z.email('must be a valid email address'));

/**
 * Only these fields are accepted: anything else (notably `role`) is rejected, so a
 * client cannot grant itself privileges. New users always get the default role.
 */
export const registerSchema = z.strictObject({
  name: requiredString().trim().min(1, 'must not be blank'),
  email: email(),
  password: requiredString()
    .min(MIN_PASSWORD_LENGTH, `must be at least ${MIN_PASSWORD_LENGTH} characters`)
    .refine(fitsBcryptLimit, `must be at most ${MAX_PASSWORD_BYTES} bytes`),
});

/**
 * Login checks only the shape of the input. Password rules are not re-applied: a wrong
 * password is answered with 401, and the policy is not revealed to someone guessing.
 */
export const loginSchema = z.strictObject({
  email: email(),
  password: requiredString().min(1, 'is required'),
});

export type RegisterInput = z.output<typeof registerSchema>;
export type LoginInput = z.output<typeof loginSchema>;
