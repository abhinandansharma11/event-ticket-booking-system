import type { ErrorRequestHandler } from 'express';
import { AppError } from '../errors/app-error';

/**
 * Turns errors thrown by routes into consistent JSON responses. Unexpected errors become
 * a generic 500 so that internal details (stack traces, database messages) never reach clients.
 */
export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof AppError) {
    const { code, message, details } = error;
    res.status(error.status).json({ error: { code, message, details } });
    return;
  }

  console.error('Unhandled error while processing a request:', error);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } });
};
