import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { connectToDatabase, disconnectFromDatabase } from '../../../src/db/connection';
import { getUnusedPort } from '../../helpers/network';
import { startTestDatabase, type TestDatabase } from '../../helpers/test-database';

/** Fail fast against unreachable servers instead of waiting for the driver's 30s default. */
const FAST_FAIL = { serverSelectionTimeoutMS: 500 };
const { connected, disconnected } = mongoose.ConnectionStates;

/** A unique collection per test keeps tests independent of each other. */
const uniqueCollection = () => mongoose.connection.collection(`probe_${randomUUID()}`);

async function unreachableUri(credentials = ''): Promise<string> {
  const port = await getUnusedPort();
  return `mongodb://${credentials}127.0.0.1:${port}/unreachable`;
}

describe('database connection', () => {
  let testDatabase: TestDatabase;

  beforeAll(async () => {
    testDatabase = await startTestDatabase();
  }, 120_000);

  afterEach(async () => {
    // Clean up through Mongoose directly so cleanup does not depend on the code under test.
    await mongoose.disconnect();
  });

  afterAll(async () => {
    await testDatabase.stop();
  });

  describe('connectToDatabase', () => {
    it('opens a connection that reads and writes real data', async () => {
      await connectToDatabase(testDatabase.uri);

      expect(mongoose.connection.readyState).toBe(connected);

      const collection = uniqueCollection();
      const marker = randomUUID();
      await collection.insertOne({ marker });
      await expect(collection.findOne({ marker })).resolves.toMatchObject({ marker });
    });

    it('rejects with a descriptive error when the server is unreachable', async () => {
      const uri = await unreachableUri();

      await expect(connectToDatabase(uri, FAST_FAIL)).rejects.toThrow(
        /unable to connect to mongodb/i,
      );
      expect(mongoose.connection.readyState).toBe(disconnected);
    });

    it('rejects a malformed connection string', async () => {
      await expect(connectToDatabase('not-a-connection-string', FAST_FAIL)).rejects.toThrow(
        /unable to connect to mongodb/i,
      );
    });

    it('never exposes credentials from the connection string in the error', async () => {
      const password = `pw-${randomUUID()}`;
      const uri = await unreachableUri(`app-user:${password}@`);

      const error: unknown = await connectToDatabase(uri, FAST_FAIL).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(Error);
      // Prove this is the real connection failure path before checking what it reveals.
      expect((error as Error).message).toMatch(/unable to connect to mongodb/i);
      expect((error as Error).message).not.toContain(password);
    });
  });

  describe('disconnectFromDatabase', () => {
    it('closes an open connection', async () => {
      await mongoose.connect(testDatabase.uri);

      await disconnectFromDatabase();

      expect(mongoose.connection.readyState).toBe(disconnected);
    });

    it('resolves when no connection is open, so shutdown is always safe', async () => {
      expect(mongoose.connection.readyState).toBe(disconnected);

      await expect(disconnectFromDatabase()).resolves.toBeUndefined();
    });
  });

  describe('isolated test replica set', () => {
    it('commits every write of a multi-document transaction', async () => {
      await connectToDatabase(testDatabase.uri);
      const [first, second] = [uniqueCollection(), uniqueCollection()];

      const session = await mongoose.startSession();
      await session.withTransaction(async () => {
        await first.insertOne({ step: 1 }, { session });
        await second.insertOne({ step: 2 }, { session });
      });
      await session.endSession();

      expect(await first.countDocuments()).toBe(1);
      expect(await second.countDocuments()).toBe(1);
    });

    it('rolls back every write when a transaction fails', async () => {
      await connectToDatabase(testDatabase.uri);
      const [first, second] = [uniqueCollection(), uniqueCollection()];

      const session = await mongoose.startSession();
      const transaction = session.withTransaction(async () => {
        await first.insertOne({ step: 1 }, { session });
        await second.insertOne({ step: 2 }, { session });
        throw new Error('simulated failure after both writes');
      });
      await expect(transaction).rejects.toThrow('simulated failure after both writes');
      await session.endSession();

      expect(await first.countDocuments()).toBe(0);
      expect(await second.countDocuments()).toBe(0);
    });
  });
});
