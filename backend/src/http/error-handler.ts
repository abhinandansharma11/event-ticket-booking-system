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

  // A client mistake, not a server fault: answered without logging, because the error
  // object carries the raw request body, which may contain credentials.
  if (isJsonParseError(error)) {
    res
      .status(400)
      .json({ error: { code: 'INVALID_JSON', message: 'The request body is not valid JSON' } });
    return;
  }

  console.error('Unhandled error while processing a request:', error);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } });
};

/**
 * express.json() tags the errors it raises for unparsable bodies with this type. Checking
 * the tag, rather than `instanceof SyntaxError`, keeps a SyntaxError thrown by our own code
 * (e.g. a bad JSON.parse on stored data) a genuine 500.
 */
function isJsonParseError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { type?: unknown }).type === 'entity.parse.failed'
  );
}
