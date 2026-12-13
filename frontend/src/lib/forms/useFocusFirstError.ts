import { useEffect, type RefObject } from 'react';

/**
 * Moves focus to the first invalid field whenever a new set of errors is shown, so keyboard
 * and screen-reader users land on the problem. Pass a new errors object for each submission.
 */
export function useFocusFirstError(form: RefObject<HTMLFormElement | null>, errors: object) {
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [form, errors]);
}
