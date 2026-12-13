import { screen, waitFor } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { buildSession } from '../../../../tests/helpers/auth';
import { mockEmptyUpcomingEvents } from '../../../../tests/helpers/events';
import { renderApp } from '../../../../tests/helpers/render-app';
import { API, server } from '../../../../tests/msw-server';

const fieldErrorOf = (input: HTMLElement) =>
  document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent;

describe('login page', () => {
  beforeEach(mockEmptyUpcomingEvents);

  const credentials = () => ({
    email: `fan-${crypto.randomUUID().slice(0, 6)}@example.test`,
    password: `pw-${crypto.randomUUID()}`,
  });

  /** Answers the login request, recording what the page sent. */
  const answerLogin = (respond: () => Response | Promise<Response>) => {
    const sent: unknown[] = [];
    server.use(
      http.post(`${API}/api/auth/login`, async ({ request }) => {
        sent.push(await request.json());
        return respond();
      }),
    );
    return sent;
  };

  it('has a labelled email and password field and a link to register', async () => {
    renderApp('/login');

    expect(await screen.findByRole('heading', { name: /log in/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/^email/i)).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText(/^password/i)).toHaveAttribute('type', 'password');
    expect(screen.getByRole('link', { name: /create an account/i })).toHaveAttribute(
      'href',
      '/register',
    );
  });

  it('logs in and shows the events page as the logged-in user', async () => {
    const session = buildSession();
    const { email, password } = credentials();
    const sent = answerLogin(() => HttpResponse.json(session));
    const { user } = renderApp('/login');

    await user.type(await screen.findByLabelText(/^email/i), `  ${email} `);
    await user.type(screen.getByLabelText(/^password/i), password);
    await user.click(screen.getByRole('button', { name: /log in/i }));

    expect(await screen.findByRole('heading', { name: /upcoming events/i })).toBeInTheDocument();
    expect(screen.getByText(session.user.name)).toBeInTheDocument();
    expect(sent).toEqual([{ email, password }]);
  });

  it('remembers the session for the next visit', async () => {
    const session = buildSession();
    answerLogin(() => HttpResponse.json(session));
    const { user, unmount } = renderApp('/login');
    const { email, password } = credentials();
    await user.type(await screen.findByLabelText(/^email/i), email);
    await user.type(screen.getByLabelText(/^password/i), password);
    await user.click(screen.getByRole('button', { name: /log in/i }));
    await screen.findByRole('heading', { name: /upcoming events/i });
    unmount();

    renderApp('/');

    expect(await screen.findByRole('heading', { name: /upcoming events/i })).toBeInTheDocument();
    expect(screen.getByText(session.user.name)).toBeInTheDocument();
  });

  it('checks the fields before sending anything', async () => {
    const { user } = renderApp('/login');

    await user.click(await screen.findByRole('button', { name: /log in/i }));

    const [email, password] = [
      screen.getByLabelText(/^email/i),
      screen.getByLabelText(/^password/i),
    ];
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(fieldErrorOf(email)).toMatch(/enter your email/i);
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(fieldErrorOf(password)).toMatch(/enter your password/i);
    expect(email).toHaveFocus();
    // No handler is registered: a request here would fail the test.
  });

  it('rejects an email address that is not valid', async () => {
    const { user } = renderApp('/login');

    await user.type(await screen.findByLabelText(/^email/i), 'fan@');
    await user.type(screen.getByLabelText(/^password/i), 'whatever-password');
    await user.click(screen.getByRole('button', { name: /log in/i }));

    expect(fieldErrorOf(screen.getByLabelText(/^email/i))).toMatch(/valid email/i);
  });

  it('shows the API message for wrong credentials and stays on the page', async () => {
    answerLogin(() =>
      HttpResponse.json(
        { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } },
        { status: 401 },
      ),
    );
    const { user, router } = renderApp('/login');
    const { email, password } = credentials();

    await user.type(await screen.findByLabelText(/^email/i), email);
    await user.type(screen.getByLabelText(/^password/i), password);
    await user.click(screen.getByRole('button', { name: /log in/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(router.state.location.pathname).toBe('/login');
    expect(localStorage.length).toBe(0);
  });

  it('explains when the server cannot be reached', async () => {
    answerLogin(() => HttpResponse.error());
    const { user } = renderApp('/login');
    const { email, password } = credentials();

    await user.type(await screen.findByLabelText(/^email/i), email);
    await user.type(screen.getByLabelText(/^password/i), password);
    await user.click(screen.getByRole('button', { name: /log in/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not reach the server/i);
  });

  it('disables the form while logging in, so it cannot be sent twice', async () => {
    const sent = answerLogin(async () => {
      await delay(50);
      return HttpResponse.json(buildSession());
    });
    const { user } = renderApp('/login');
    const { email, password } = credentials();
    await user.type(await screen.findByLabelText(/^email/i), email);
    await user.type(screen.getByLabelText(/^password/i), password);

    await user.click(screen.getByRole('button', { name: /log in/i }));

    expect(screen.getByRole('button', { name: /logging in/i })).toBeDisabled();
    await screen.findByRole('heading', { name: /upcoming events/i });
    expect(sent).toHaveLength(1);
  });

  it('sends a logged-in user straight to the events page', async () => {
    const { router } = renderApp('/login', { storedSession: buildSession() });

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });
});
