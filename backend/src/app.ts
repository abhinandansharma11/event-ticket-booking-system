import express, { type Express } from 'express';
import { errorHandler } from './http/error-handler';
import { authRouter } from './modules/auth/auth.routes';

/**
 * Builds and configures the Express application without starting an HTTP server.
 *
 * Keeping this separate from `server.ts` lets tests exercise the full request
 * pipeline in-process with Supertest, with no open ports or startup side effects.
 */
export function createApp(): Express {
  const app = express();
  app.use(express.json());

  // Liveness probe for monitoring and deployment health checks.
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api/auth', authRouter);

  // Registered last so it receives errors from every route above.
  app.use(errorHandler);

  return app;
}
