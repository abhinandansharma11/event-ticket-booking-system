import express, { type Express } from 'express';

/**
 * Builds and configures the Express application without starting an HTTP server.
 *
 * Keeping this separate from `server.ts` lets tests exercise the full request
 * pipeline in-process with Supertest, with no open ports or startup side effects.
 */
export function createApp(): Express {
  const app = express();

  // Liveness probe for monitoring and deployment health checks.
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  return app;
}
