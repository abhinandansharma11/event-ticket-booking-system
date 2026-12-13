import type { z } from 'zod';
import { ValidationError, type FieldError } from '../errors/app-error';

/** Parses untrusted input with a zod schema, or throws a ValidationError listing every problem. */
export function validate<Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
): z.output<Schema> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  throw new ValidationError(result.error.issues.flatMap(toFieldErrors));
}

function toFieldErrors(issue: z.core.$ZodIssue): FieldError[] {
  // Unknown fields are reported on the object itself; name each one so clients see what to remove.
  if (issue.code === 'unrecognized_keys') {
    return issue.keys.map((key) => ({ field: key, message: 'is not allowed' }));
  }
  return [{ field: issue.path.join('.'), message: issue.message }];
}
