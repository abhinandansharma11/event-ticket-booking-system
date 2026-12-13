import { screen, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { buildSession } from '../../../../tests/helpers/auth';
import { mockEmptyUpcomingEvents } from '../../../../tests/helpers/events';
import { renderApp } from '../../../../tests/helpers/render-app';
import { API, server } from '../../../../tests/msw-server';

const fieldErrorOf = (input: HTMLElement) =>
  document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent;

describe('registration page', () => {
  beforeEach(mockEmptyUpcomingEvents);

  const details = () => ({
    name: 'Priya Natarajan',
    email: `new-${crypto.randomUUID().slice(0, 6)}@example.test`,
    password: `pw-${crypto.randomUUID()}`,
  });

  const fillIn = async (
    user: ReturnType<typeof renderApp>['user'],
    {
      name,
      email,
      password,
      confirm = password,
    }: ReturnType<typeof details> & { confirm?: string },
  ) => {
    if (name) await user.type(await screen.findByLabelText(/^name/i), name);
    if (email) await user.type(screen.getByLabelText(/^email/i), email);
    if (password) await user.type(screen.getByLabelText(/^password/i), password);
    if (confirm) await user.type(screen.getByLabelText(/^confirm password/i), confirm);
    await user.click(screen.getByRole('button', { name: /create account/i }));
  };

  const apiError = (status: number, code: string, message: string, details?: object[]) =>
    HttpResponse.json({ error: { code, message, details } }, { status });

  it('has labelled fields and a link to log in', async () => {
    renderApp('/register');

    expect(await screen.findByRole('heading', { name: /create an account/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/^name/i)).toHaveAttribute('autocomplete', 'name');
    expect(screen.getByLabelText(/^email/i)).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText(/^password/i)).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.getByLabelText(/^confirm password/i)).toHaveAttribute('type', 'password');
    // Scoped to the page: the header has its own "Log in" link.
    expect(within(screen.getByRole('main')).getByRole('link', { name: /log in/i })).toHaveAttribute(
      'href',
      '/login',
    );
  });

  it('registers, logs the new user in and shows the events page', async () => {
    const input = details();
    const session = buildSession({ name: input.name, email: input.email });
    const sent: { register?: unknown; login?: unknown } = {};
    server.use(
      http.post(`${API}/api/auth/register`, async ({ request }) => {
        sent.register = await request.json();
        return HttpResponse.json({ user: session.user }, { status: 201 });
      }),
      http.post(`${API}/api/auth/login`, async ({ request }) => {
        sent.login = await request.json();
        return HttpResponse.json(session);
      }),
    );
    const { user } = renderApp('/register');

    await fillIn(user, input);

    expect(await screen.findByRole('heading', { name: /upcoming events/i })).toBeInTheDocument();
    expect(screen.getByText(input.name)).toBeInTheDocument();
    // The confirmation stays in the browser; the API receives only what it accepts.
    expect(sent).toEqual({
      register: input,
      login: { email: input.email, password: input.password },
    });
  });

  it.each<[string, Partial<ReturnType<typeof details>> & { confirm?: string }, RegExp, RegExp]>([
    ['the name is blank', { name: '   ' }, /^name/i, /enter your name/i],
    ['the email is not valid', { email: 'new@example' }, /^email/i, /valid email/i],
    [
      'the password is too short',
      { password: 'short7!', confirm: 'short7!' },
      /^password/i,
      /at least 8/i,
    ],
    [
      'the password is over 72 bytes (37 two-byte characters)',
      { password: 'é'.repeat(37), confirm: 'é'.repeat(37) },
      /^password/i,
      /too long/i,
    ],
    [
      'the passwords do not match',
      { confirm: 'something-else' },
      /^confirm password/i,
      /do not match/i,
    ],
  ])('does not send anything when %s', async (_case, overrides, label, message) => {
    const { user } = renderApp('/register');

    await fillIn(user, { ...details(), ...overrides });

    const field = screen.getByLabelText(label);
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(fieldErrorOf(field)).toMatch(message);
  });

  it('accepts a password of exactly 8 characters', async () => {
    const input = { ...details(), password: 'exactly8' };
    server.use(
      http.post(`${API}/api/auth/register`, () =>
        HttpResponse.json({ user: buildSession().user }, { status: 201 }),
      ),
      http.post(`${API}/api/auth/login`, () => HttpResponse.json(buildSession())),
    );
    const { user } = renderApp('/register');

    await fillIn(user, input);

    expect(await screen.findByRole('heading', { name: /upcoming events/i })).toBeInTheDocument();
  });

  it('sends the user to login if account creation succeeds but automatic login fails', async () => {
    const input = details();
    const { user: registeredUser } = buildSession({ name: input.name, email: input.email });
    server.use(
      http.post(`${API}/api/auth/register`, () =>
        HttpResponse.json({ user: registeredUser }, { status: 201 }),
      ),
      http.post(`${API}/api/auth/login`, () => HttpResponse.error()),
    );
    const { router, user } = renderApp('/register');

    await fillIn(user, input);

    expect(await screen.findByRole('heading', { name: /^log in$/i })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/account was created/i);
    expect(screen.getByLabelText(/^email/i)).toHaveValue(input.email);
    expect(screen.getByLabelText(/^password/i)).toHaveValue('');
    expect(router.state.location.pathname).toBe('/login');
    expect(localStorage.length).toBe(0);
  });

  it('shows an email that is already registered on the email field', async () => {
    server.use(
      http.post(`${API}/api/auth/register`, () =>
        apiError(409, 'EMAIL_ALREADY_REGISTERED', 'An account with this email already exists'),
      ),
    );
    const { user } = renderApp('/register');

    await fillIn(user, details());

    const email = screen.getByLabelText(/^email/i);
    await vi.waitFor(() => expect(email).toHaveAttribute('aria-invalid', 'true'));
    expect(fieldErrorOf(email)).toMatch(/already exists/i);
    expect(localStorage.length).toBe(0);
  });

  it('shows field problems reported by the API next to their fields', async () => {
    server.use(
      http.post(`${API}/api/auth/register`, () =>
        apiError(400, 'VALIDATION_ERROR', 'The request contains invalid data', [
          { field: 'name', message: 'must not be blank' },
        ]),
      ),
    );
    const { user } = renderApp('/register');

    await fillIn(user, details());

    const name = screen.getByLabelText(/^name/i);
    await vi.waitFor(() => expect(name).toHaveAttribute('aria-invalid', 'true'));
    expect(fieldErrorOf(name)).toMatch(/must not be blank/i);
  });

  it('shows other API errors as an alert', async () => {
    server.use(
      http.post(`${API}/api/auth/register`, () =>
        apiError(500, 'INTERNAL_ERROR', 'Something went wrong'),
      ),
    );
    const { user } = renderApp('/register');

    await fillIn(user, details());

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
  });

  it('disables the form while the account is being created', async () => {
    server.use(
      http.post(`${API}/api/auth/register`, async () => {
        await delay(50);
        return apiError(500, 'INTERNAL_ERROR', 'Something went wrong');
      }),
    );
    const { user } = renderApp('/register');

    await fillIn(user, details());

    expect(screen.getByRole('button', { name: /creating account/i })).toBeDisabled();
    await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: /create account/i })).toBeEnabled();
  });
});
