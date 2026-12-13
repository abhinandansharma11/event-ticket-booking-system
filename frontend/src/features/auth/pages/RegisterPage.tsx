import { useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Alert } from '../../../components/ui/Alert';
import { Button } from '../../../components/ui/Button';
import { TextField } from '../../../components/ui/TextField';
import { toSubmitErrors } from '../../../lib/forms/api-errors';
import { useFocusFirstError } from '../../../lib/forms/useFocusFirstError';
import { byteLength, hasErrors, isEmail, type FieldErrors } from '../../../lib/forms/validation';
import { AuthLayout } from '../AuthLayout';
import type { AuthRouteState } from '../route-guards';
import { useAuth } from '../useAuth';

const FIELDS = ['name', 'email', 'password', 'confirmPassword'] as const;
type Field = (typeof FIELDS)[number];

/** The API's password rules: at least 8 characters, at most 72 bytes (bcrypt's limit). */
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72;

function validate({ name, email, password, confirmPassword }: Record<Field, string>) {
  const errors: FieldErrors<Field> = {};
  if (!name) errors.name = 'Enter your name';
  if (!email) errors.email = 'Enter your email address';
  else if (!isEmail(email)) errors.email = 'Enter a valid email address, like name@example.com';
  if (password.length < MIN_PASSWORD_LENGTH) {
    errors.password = `Use at least ${MIN_PASSWORD_LENGTH} characters`;
  } else if (byteLength(password) > MAX_PASSWORD_BYTES) {
    errors.password = 'This password is too long; use fewer or simpler characters';
  }
  if (!errors.password && confirmPassword !== password) {
    errors.confirmPassword = 'The passwords do not match';
  }
  return errors;
}

export function RegisterPage() {
  const { register, logIn } = useAuth();
  const routeState = useLocation().state as AuthRouteState | null;
  const navigate = useNavigate();
  const [values, setValues] = useState<Record<Field, string>>({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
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
    const input = { ...values, name: values.name.trim(), email: values.email.trim() };
    const errors = validate(input);
    setFieldErrors(errors);
    setFormError(null);
    if (hasErrors(errors)) return;

    setSubmitting(true);
    const { name, email, password } = input;
    try {
      // The confirmation never leaves the browser.
      await register({ name, email, password });
    } catch (error) {
      const result = toSubmitErrors(error, FIELDS, { EMAIL_ALREADY_REGISTERED: 'email' });
      setFieldErrors(result.fieldErrors);
      setFormError(result.formError);
      setSubmitting(false);
      return;
    }

    try {
      await logIn({ email, password });
    } catch {
      // The account already exists. Let the user retry login without registering again.
      await navigate('/login', {
        replace: true,
        state: { from: routeState?.from, registeredEmail: email } satisfies AuthRouteState,
      });
    }
  }

  return (
    <AuthLayout tagline="Good seats go fast. Save yours.">
      <h1 className="font-display text-3xl font-semibold tracking-tight">Create an account</h1>
      <p className="mt-2 text-ink-muted">
        Already registered?{' '}
        <Link
          to="/login"
          state={routeState}
          className="font-semibold text-accent-strong underline-offset-4 hover:underline"
        >
          Log in
        </Link>
      </p>

      {formError && (
        <div className="mt-6">
          <Alert tone="error">{formError}</Alert>
        </div>
      )}

      <form
        ref={form}
        noValidate
        onSubmit={handleSubmit}
        aria-busy={submitting}
        className="mt-6 flex flex-col gap-5"
      >
        <TextField
          label="Name"
          name="name"
          autoComplete="name"
          value={values.name}
          onChange={change('name')}
          error={fieldErrors.name}
        />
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
          autoComplete="new-password"
          hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
          value={values.password}
          onChange={change('password')}
          error={fieldErrors.password}
        />
        <TextField
          label="Confirm password"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          value={values.confirmPassword}
          onChange={change('confirmPassword')}
          error={fieldErrors.confirmPassword}
        />
        <Button type="submit" disabled={submitting} className="mt-2 w-full">
          {submitting ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </AuthLayout>
  );
}
