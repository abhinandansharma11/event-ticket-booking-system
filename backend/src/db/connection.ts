export interface DatabaseConnectionOptions {
  /** How long the driver waits to find a reachable server before failing. */
  serverSelectionTimeoutMS?: number;
}

/**
 * Opens the application's MongoDB connection.
 * Rejects with a descriptive error, free of credentials, when the database cannot be reached.
 */
export function connectToDatabase(
  _uri: string,
  _options?: DatabaseConnectionOptions,
): Promise<void> {
  return Promise.reject(new Error('Not implemented'));
}

/** Closes the application's MongoDB connection; safe to call when no connection is open. */
export function disconnectFromDatabase(): Promise<void> {
  return Promise.reject(new Error('Not implemented'));
}
