import { z } from 'zod';

const MIN_PASSWORD_LENGTH = 8;
/** bcrypt ignores everything after 72 bytes, so longer passwords would be silently truncated. */
const MAX_PASSWORD_BYTES = 72;

const requiredString = () =>
  z.string({ error: (issue) => (issue.input === undefined ? 'is required' : 'must be a string') });

/**
 * Only these fields are accepted: anything else (notably `role`) is rejected, so a
 * client cannot grant itself privileges. New users always get the default role.
 */
export const registerSchema = z.strictObject({
  name: requiredString().trim().min(1, 'must not be blank'),
  email: requiredString().trim().toLowerCase().pipe(z.email('must be a valid email address')),
  password: requiredString()
    .min(MIN_PASSWORD_LENGTH, `must be at least ${MIN_PASSWORD_LENGTH} characters`)
    .refine(
      (password) => Buffer.byteLength(password, 'utf8') <= MAX_PASSWORD_BYTES,
      `must be at most ${MAX_PASSWORD_BYTES} bytes`,
    ),
});

export type RegisterInput = z.output<typeof registerSchema>;
