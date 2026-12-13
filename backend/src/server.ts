import { loadConfig } from './config/env';
import { startServer } from './start-server';

/**
 * Process entry point: validates configuration, starts the server and handles shutdown.
 * Environment variables are loaded from `.env` by Node's `--env-file-if-exists` flag (see npm scripts);
 * in production they come from the hosting platform.
 */

/** SIGTERM is sent by hosting platforms (e.g. Render) on deploys and restarts; SIGINT by Ctrl+C. */
const SHUTDOWN_SIGNALS: NodeJS.Signals[] = ['SIGTERM', 'SIGINT'];

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const server = await startServer({
    port: config.port,
    mongodbUri: config.mongodbUri,
    auth: config.auth,
    corsOrigins: config.corsOrigins,
  });
  console.log(`API server listening on port ${server.port} (${config.nodeEnv})`);

  for (const signal of SHUTDOWN_SIGNALS) {
    process.once(signal, () => {
      console.log(`${signal} received: finishing in-flight requests and closing connections`);
      server.stop().then(
        () => process.exit(0),
        (error: unknown) => {
          console.error(`Error during shutdown: ${errorMessage(error)}`);
          process.exit(1);
        },
      );
    });
  }
}

main().catch((error: unknown) => {
  console.error(`Failed to start server: ${errorMessage(error)}`);
  process.exit(1);
});
