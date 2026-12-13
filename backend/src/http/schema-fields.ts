import { z } from 'zod';

/** Messages shared by request fields: absent ("is required") versus the wrong JSON type. */
const typeError = (expected: string) => (issue: { input: unknown }) =>
  issue.input === undefined ? 'is required' : `must be a ${expected}`;

export const requiredString = () => z.string({ error: typeError('string') });

/** A required string with surrounding whitespace removed, which must not end up empty. */
export const nonBlankString = () => requiredString().trim().min(1, 'must not be blank');

export const requiredNumber = () => z.number({ error: typeError('number') });
