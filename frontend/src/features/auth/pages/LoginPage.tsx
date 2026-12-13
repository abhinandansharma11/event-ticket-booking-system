import { useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { Alert } from '../../../components/ui/Alert';
import { Button } from '../../../components/ui/Button';
import { TextField } from '../../../components/ui/TextField';
import { toSubmitErrors } from '../../../lib/forms/api-errors';
import { useFocusFirstError } from '../../../lib/forms/useFocusFirstError';
import { hasErrors, isEmail, type FieldErrors } from '../../../lib/forms/validation';
import { AuthLayout } from '../AuthLayout';
import type { AuthRouteState } from '../route-guards';
import { useAuth } from '../useAuth';

const FIELDS = ['email', 'password'] as const;
type Field = (typeof FIELDS)[number];

function validate({ email, password }: Record<Field, string>): FieldErrors<Field> {
  const errors: FieldErrors<Field> = {};
  if (!email) errors.email = 'Enter your email address';
  else if (!isEmail(email)) errors.email = 'Enter a valid email address, like name@example.com';
  if (!password) errors.password = 'Enter your password';
  return errors;
}

export function LoginPage() {
  const { logIn, endedBy } = useAuth();
  const routeState = useLocation().state as AuthRouteState | null;
  const registeredEmail = routeState?.registeredEmail;
  const [values, setValues] = useState<Record<Field, string>>({
    email: registeredEmail ?? '',
    password: '',
  });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<Field>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useFocusFirstError(form, fieldErrors);

  const change = (field: Field) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [field]: event.target.value }));

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const credentials = { email: values.email.trim(), password: values.password };
    const errors = validate(credentials);
    setFieldErrors(errors);
    setFormError(null);
    if (hasErrors(errors)) return;

    setSubmitting(true);
    try {
      // On success the session changes and the guest-only route moves on by itself.
      await logIn(credentials);
    } catch (error) {
      const result = toSubmitErrors(error, FIELDS);
      setFieldErrors(result.fieldErrors);
      setFormError(result.formError);
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout tagline="Your next night out starts here.">
      <h1 className="font-display text-3xl font-semibold tracking-tight">Log in</h1>
      <p className="mt-2 text-ink-muted">
        New here?{' '}
        <Link
          to="/register"
          state={routeState?.from ? ({ from: routeState.from } satisfies AuthRouteState) : null}
          className="font-semibold text-accent-strong underline-offset-4 hover:underline"
        >
          Create an account
        </Link>
      </p>

      <div className="mt-6 flex flex-col gap-3 empty:hidden">
        {registeredEmail ? (
          <Alert tone="info">Your account was created. Log in to continue.</Alert>
        ) : endedBy === 'expired' ? (
          <Alert tone="info">Your session has expired. Please log in again.</Alert>
        ) : null}
        {formError && <Alert tone="error">{formError}</Alert>}
      </div>

      <form
        ref={form}
        noValidate
        onSubmit={handleSubmit}
        aria-busy={submitting}
        className="mt-6 flex flex-col gap-5"
      >
        <TextField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          value={values.email}
          onChange={change('email')}
          error={fieldErrors.email}
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={values.password}
          onChange={change('password')}
          error={fieldErrors.password}
        />
        <Button type="submit" disabled={submitting} className="mt-2 w-full">
          {submitting ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
    </AuthLayout>
  );
}
