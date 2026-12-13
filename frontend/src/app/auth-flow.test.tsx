import { act, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { buildSession } from '../../tests/helpers/auth';
import { renderApp } from '../../tests/helpers/render-app';
import { API, server } from '../../tests/msw-server';

describe('authentication across the app', () => {
  const banner = () => screen.getByRole('banner');

  describe('when logged out', () => {
    it('sends a visitor to the login page instead of the events page', async () => {
      const { router } = renderApp('/');

      expect(await screen.findByRole('heading', { name: /log in/i })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/login');
    });

    it('returns to the page that was asked for after logging in', async () => {
      server.use(http.post(`${API}/api/auth/login`, () => HttpResponse.json(buildSession())));
      const { router, user } = renderApp('/?view=tonight');

      await user.type(await screen.findByLabelText(/^email/i), 'fan@example.test');
      await user.type(screen.getByLabelText(/^password/i), 'a-password');
      await user.click(screen.getByRole('button', { name: /log in/i }));

      await screen.findByRole('heading', { name: /upcoming events/i });
      expect(router.state.location).toMatchObject({ pathname: '/', search: '?view=tonight' });
    });

    it('offers log in and register links, and no logout', async () => {
      renderApp('/login');

      await screen.findByRole('heading', { name: /log in/i });
      expect(within(banner()).getByRole('link', { name: /^log in$/i })).toHaveAttribute(
        'href',
        '/login',
      );
      expect(within(banner()).getByRole('link', { name: /register/i })).toHaveAttribute(
        'href',
        '/register',
      );
      expect(within(banner()).queryByRole('button', { name: /log out/i })).not.toBeInTheDocument();
    });

    it('still shows the not-found page without logging in', async () => {
      renderApp('/no-such-page');

      expect(await screen.findByRole('heading', { name: /page not found/i })).toBeInTheDocument();
    });
  });

  describe('when logged in', () => {
    it('restores the session from the previous visit', async () => {
      const session = buildSession();

      renderApp('/', { storedSession: session });

      expect(await screen.findByRole('heading', { name: /upcoming events/i })).toBeInTheDocument();
      expect(within(banner()).getByText(session.user.name)).toBeInTheDocument();
    });

    it('treats a stored session whose token has expired as logged out', async () => {
      const { router } = renderApp('/', { storedSession: buildSession({}, -60) });

      await screen.findByRole('heading', { name: /log in/i });
      expect(router.state.location.pathname).toBe('/login');
      expect(localStorage.length).toBe(0);
    });

    it('logs out from the header, forgetting the session', async () => {
      const { router, user } = renderApp('/', { storedSession: buildSession() });

      await user.click(await within(banner()).findByRole('button', { name: /log out/i }));

      expect(await screen.findByRole('heading', { name: /log in/i })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/login');
      expect(localStorage.length).toBe(0);
      expect(screen.queryByText(/session has expired/i)).not.toBeInTheDocument();
    });

    it('logs out and explains why when the API rejects the token', async () => {
      server.use(
        http.get(`${API}/api/events`, () =>
          HttpResponse.json(
            { error: { code: 'INVALID_TOKEN', message: 'The access token is not valid' } },
            { status: 401 },
          ),
        ),
      );
      const { services } = renderApp('/', { storedSession: buildSession() });
      await screen.findByRole('heading', { name: /upcoming events/i });

      await act(() => services.api.get('/api/events').catch(() => undefined));

      expect(await screen.findByRole('heading', { name: /log in/i })).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(/session has expired/i);
      expect(localStorage.length).toBe(0);
    });

    it('marks an admin as such in the header', async () => {
      renderApp('/', { storedSession: buildSession({ role: 'admin' }) });

      expect(await within(banner()).findByText(/^admin$/i)).toBeInTheDocument();
    });

    it('does not mark a regular user as an admin', async () => {
      renderApp('/', { storedSession: buildSession({ role: 'user' }) });

      await screen.findByRole('heading', { name: /upcoming events/i });
      expect(within(banner()).queryByText(/^admin$/i)).not.toBeInTheDocument();
    });

    it('hides the log in and register links', async () => {
      renderApp('/', { storedSession: buildSession() });

      await screen.findByRole('heading', { name: /upcoming events/i });
      await waitFor(() =>
        expect(within(banner()).queryByRole('link', { name: /register/i })).not.toBeInTheDocument(),
      );
    });
  });
});
