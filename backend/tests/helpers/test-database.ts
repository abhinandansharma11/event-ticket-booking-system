import { MongoMemoryReplSet } from 'mongodb-memory-server';

/** A disposable MongoDB instance that exists only for the lifetime of a test file. */
export interface TestDatabase {
  uri: string;
  stop(): Promise<void>;
}

/**
 * Starts an isolated, single-node MongoDB replica set in memory.
 *
 * A replica set (rather than a standalone server) is required because multi-document
 * transactions, used by bookings and cancellations, are only supported on replica sets.
 * Each test file gets its own instance, so tests never touch development or production data.
 */
export async function startTestDatabase(): Promise<TestDatabase> {
  const replicaSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });

  return {
    uri: replicaSet.getUri(),
    stop: async () => {
      await replicaSet.stop();
    },
  };
}
