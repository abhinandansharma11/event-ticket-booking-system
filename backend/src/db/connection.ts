import mongoose from 'mongoose';

export interface DatabaseConnectionOptions {
  /** How long the driver waits to find a reachable server before failing. */
  serverSelectionTimeoutMS?: number;
}

/**
 * Opens the application's MongoDB connection.
 * Rejects with a descriptive error, free of credentials, when the database cannot be reached.
 */
export async function connectToDatabase(
  uri: string,
  options: DatabaseConnectionOptions = {},
): Promise<void> {
  try {
    await mongoose.connect(uri, options);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    // The driver's messages describe the failure (refused, DNS, auth, parse) without echoing the URI.
    throw new Error(`Unable to connect to MongoDB: ${reason}`, { cause: error });
  }
}

/** Closes the application's MongoDB connection; safe to call when no connection is open. */
export async function disconnectFromDatabase(): Promise<void> {
  await mongoose.disconnect();
}
