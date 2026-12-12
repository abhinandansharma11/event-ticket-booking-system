import { createApp } from './app';

/**
 * Process entry point: builds the app and binds it to a port.
 * Environment variables are loaded from `.env` by Node's `--env-file-if-exists` flag (see npm scripts).
 */
const DEFAULT_PORT = 3000;
const port = Number(process.env.PORT ?? DEFAULT_PORT);

createApp().listen(port, (error?: Error) => {
  if (error) {
    throw error;
  }
  console.log(`API server listening on http://localhost:${port}`);
});
