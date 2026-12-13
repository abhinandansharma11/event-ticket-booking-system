import type { DatabaseConnectionOptions } from './db/connection';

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
export function startServer(_options: StartServerOptions): Promise<RunningServer> {
  return Promise.reject(new Error('Not implemented'));
}
