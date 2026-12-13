import { z } from 'zod';

/** Messages shared by request fields: absent ("is required") versus the wrong JSON type. */
const typeError = (expected: string) => (issue: { input: unknown }) =>
  issue.input === undefined ? 'is required' : `must be a ${expected}`;

export const requiredString = () => z.string({ error: typeError('string') });

/** A required string with surrounding whitespace removed, which must not end up empty. */
export const nonBlankString = () => requiredString().trim().min(1, 'must not be blank');

export const requiredNumber = () => z.number({ error: typeError('number') });

/** A whole number within JavaScript's safe integer range (zod's int() enforces both). */
export const wholeNumber = () => requiredNumber().int('must be a whole number');

/**
 * A MongoDB id as it appears in a URL: exactly 24 hexadecimal characters. Stricter than
 * mongoose's isValidObjectId, which also accepts any 12-character string.
 */
export const objectIdString = () => requiredString().regex(/^[0-9a-f]{24}$/i, 'must be a valid id');

/** Route parameters of endpoints that address one record by id, e.g. /api/events/:id. */
export const idParamsSchema = z.object({ id: objectIdString() });
