const DUPLICATE_KEY_ERROR = 11000;

/** True when MongoDB rejected a write because of the unique index on the given field. */
export function isDuplicateKeyError(error: unknown, field: string): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, keyPattern } = error as { code?: unknown; keyPattern?: Record<string, unknown> };
  return code === DUPLICATE_KEY_ERROR && keyPattern !== undefined && field in keyPattern;
}
