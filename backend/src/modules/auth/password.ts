import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';

/** bcrypt work factor: each +1 doubles the cost of hashing, and of brute-forcing a leaked hash. */
const BCRYPT_COST = 12;

/** bcrypt ignores everything after 72 bytes, so longer passwords would be silently truncated. */
export const MAX_PASSWORD_BYTES = 72;

export const fitsBcryptLimit = (password: string) =>
  Buffer.byteLength(password, 'utf8') <= MAX_PASSWORD_BYTES;

export const hashPassword = (password: string) => bcrypt.hash(password, BCRYPT_COST);

/** A hash of a random value no one knows, created on first use and then reused. */
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword(randomBytes(32).toString('hex')));

/**
 * Checks a password against a stored hash. When there is no stored hash (unknown account),
 * it still runs a full bcrypt comparison against a dummy hash, so both cases take about the
 * same time and response timing does not reveal which emails are registered.
 *
 * A password longer than bcrypt's 72-byte limit never matches: bcrypt would compare only its
 * first 72 bytes, letting "<real password>extra" through.
 */
export async function verifyPassword(password: string, storedHash?: string): Promise<boolean> {
  const matches = await bcrypt.compare(password, storedHash ?? (await getDummyHash()));
  return matches && storedHash !== undefined && fitsBcryptLimit(password);
}
