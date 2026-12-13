import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Express } from 'express';
import { createApp } from './app';
import {
  connectToDatabase,
  disconnectFromDatabase,
  type DatabaseConnectionOptions,
} from './db/connection';

export interface StartServerOptions {
  port: number;
  mongodbUri: string;
  connectionOptions?: DatabaseConnectionOptions;
}

export interface RunningServer {
  /** The port the HTTP server is actually bound to (useful when started on port 0). */
  readonly port: number;
  /** Stops accepting HTTP requests, then closes the database connection. */
  stop(): Promise<void>;
}

/**
 * Connects to the database first and only then starts accepting HTTP requests,
 * so the API never serves traffic without a working database.
 */
export async function startServer(options: StartServerOptions): Promise<RunningServer> {
  await connectToDatabase(options.mongodbUri, options.connectionOptions);

  let server: Server;
  try {
    server = await listen(createApp(), options.port);
  } catch (error) {
    // Don't leave the database connection open when the server can't start. The startup
    // error is the one worth reporting, so a failure while disconnecting must not replace it.
    await disconnectFromDatabase().catch(() => undefined);
    throw error;
  }

  return {
    port: (server.address() as AddressInfo).port,
    stop: async () => {
      await close(server);
      await disconnectFromDatabase();
    },
  };
}

function listen(app: Express, port: number): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = createServer(app);
    server.once('error', reject);
    server.listen(port, () => resolve(server));
  });
}

/** Stops accepting new connections and resolves once in-flight requests have finished. */
function close(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}
