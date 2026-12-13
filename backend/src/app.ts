import cors from 'cors';
import express, { type Express } from 'express';
import { errorHandler } from './http/error-handler';
import { createAuthRouter } from './modules/auth/auth.routes';
import type { AuthSettings } from './modules/auth/auth.settings';
import { createBookingsRouter } from './modules/bookings/bookings.routes';
import { createEventsRouter } from './modules/events/events.routes';

/** Everything the application needs from its environment, passed in rather than read globally. */
export interface AppOptions {
  auth: AuthSettings;
  /** Exact browser origins allowed to call the API cross-site (see CORS_ORIGINS). */
  corsOrigins?: readonly string[];
}

/** How long browsers may reuse a preflight answer before asking again. */
const PREFLIGHT_CACHE_SECONDS = 600;

/**
 * Builds and configures the Express application without starting an HTTP server.
 *
 * Keeping this separate from `server.ts` lets tests exercise the full request
 * pipeline in-process with Supertest, with no open ports or startup side effects.
 */
export function createApp(options: AppOptions): Express {
  const app = express();

  // First, so every response (including errors) carries the CORS headers the browser needs
  // to let the frontend read it. Only listed origins are approved, matched exactly. No
  // credentials: the token is sent in the Authorization header, never in cookies.
  app.use(
    cors({
      origin: [...(options.corsOrigins ?? [])],
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
      allowedHeaders: ['Authorization', 'Content-Type'],
      maxAge: PREFLIGHT_CACHE_SECONDS,
    }),
  );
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
