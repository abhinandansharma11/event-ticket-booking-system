import express, { type Express } from 'express';
import { errorHandler } from './http/error-handler';
import { createAuthRouter } from './modules/auth/auth.routes';
import type { AuthSettings } from './modules/auth/auth.settings';
import { createBookingsRouter } from './modules/bookings/bookings.routes';
import { createEventsRouter } from './modules/events/events.routes';

/** Everything the application needs from its environment, passed in rather than read globally. */
export interface AppOptions {
  auth: AuthSettings;
}

/**
 * Builds and configures the Express application without starting an HTTP server.
 *
 * Keeping this separate from `server.ts` lets tests exercise the full request
 * pipeline in-process with Supertest, with no open ports or startup side effects.
 */
export function createApp(options: AppOptions): Express {
  const app = express();
  app.use(express.json());

  // Liveness probe for monitoring and deployment health checks.
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api/auth', createAuthRouter(options.auth));
  app.use('/api/events', createEventsRouter(options.auth));
  app.use('/api/bookings', createBookingsRouter(options.auth));

  // Registered last so it receives errors from every route above.
  app.use(errorHandler);

  return app;
}
