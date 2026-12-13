import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AppProviders } from '../../src/app/AppProviders';
import { routes } from '../../src/app/routes';
import { createAppServices } from '../../src/app/services';
import type { Session } from '../../src/features/auth/session';
import { writeStoredSession } from '../../src/features/auth/session-storage';
import { API } from '../msw-server';

interface RenderAppOptions {
  /** A session saved by an earlier visit, as if the user had logged in before. */
  storedSession?: Pick<Session, 'token' | 'user'>;
}

/** Renders the whole app at `path`, wired exactly as in production except for the router. */
export function renderApp(path = '/', { storedSession }: RenderAppOptions = {}) {
  if (storedSession) writeStoredSession(localStorage, storedSession);
  const services = createAppServices({ apiBaseUrl: API, storage: localStorage });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const view = render(
    <AppProviders services={services}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  // No pause between keystrokes: typing long test values one key at a time is otherwise slow.
  return { ...view, router, services, user: userEvent.setup({ delay: null }) };
}
