/** Problems with a form's fields, keyed by field name; a field without a problem is absent. */
export type FieldErrors<Field extends string> = Partial<Record<Field, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isEmail = (value: string) => EMAIL_PATTERN.test(value);

/** Size in UTF-8 bytes, which is what the API's password limit counts. */
export const byteLength = (value: string) => new TextEncoder().encode(value).length;

export const hasErrors = (errors: object) => Object.keys(errors).length > 0;
