import { ApiError } from '../api/client';
import type { FieldErrors } from './validation';

export interface SubmitErrors<Field extends string> {
  fieldErrors: FieldErrors<Field>;
  /** A problem that belongs to the form as a whole, shown above it. */
  formError: string | null;
}

export const apiErrorMessage = (error: unknown): string =>
  error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';

/**
 * Splits a failed submission into messages for the form's own fields and one for the form.
 * `fieldsByCode` places errors that concern one field, e.g. EMAIL_ALREADY_REGISTERED -> email.
 */
export function toSubmitErrors<Field extends string>(
  error: unknown,
  fields: readonly Field[],
  fieldsByCode: Partial<Record<string, Field>> = {},
): SubmitErrors<Field> {
  if (!(error instanceof ApiError)) {
    return { fieldErrors: {}, formError: apiErrorMessage(error) };
  }

  const codeField = fieldsByCode[error.code];
  if (codeField)
    return { fieldErrors: { [codeField]: error.message } as FieldErrors<Field>, formError: null };

  const fieldErrors: FieldErrors<Field> = {};
  const unplaced = error.details.filter(({ field, message }) => {
    if (!(fields as readonly string[]).includes(field)) return true;
    fieldErrors[field as Field] = `${capitalise(field)} ${message}`;
    return false;
  });
  const placedAll = error.details.length > 0 && unplaced.length === 0;
  return { fieldErrors, formError: placedAll ? null : error.message };
}

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
