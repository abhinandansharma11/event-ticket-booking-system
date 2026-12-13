import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { UserModel } from '../../../src/modules/users/user.model';
import { startServer, type RunningServer } from '../../../src/start-server';
import { buildAuthSettings } from '../../helpers/fixtures/auth-settings';
import { getUnusedPort, occupyPort } from '../../helpers/network';
import { startTestDatabase, type TestDatabase } from '../../helpers/test-database';

const { connected, disconnected } = mongoose.ConnectionStates;
const auth = buildAuthSettings();

const healthUrl = (port: number) => `http://127.0.0.1:${port}/api/health`;

const withDatabaseName = (uri: string, databaseName: string) => {
  const url = new URL(uri);
  url.pathname = `/${databaseName}`;
  return url.toString();
};

describe('startServer', () => {
  let testDatabase: TestDatabase;
  let server: RunningServer | undefined;

  beforeAll(async () => {
    testDatabase = await startTestDatabase();
  }, 120_000);

  afterEach(async () => {
    await server?.stop();
    server = undefined;
    await mongoose.disconnect();
  });

  afterAll(async () => {
    await testDatabase.stop();
  });

  it('connects to the database and then serves HTTP requests', async () => {
    server = await startServer({ auth, port: 0, mongodbUri: testDatabase.uri });

    expect(mongoose.connection.readyState).toBe(connected);
    const response = await fetch(healthUrl(server.port));
    expect(response.status).toBe(200);
  });

  it('applies the configured CORS origins to the running server', async () => {
    const origin = `https://${randomUUID().slice(0, 8)}.tickets.test`;
    server = await startServer({
      auth,
      port: 0,
      mongodbUri: testDatabase.uri,
      corsOrigins: [origin],
    });

    const response = await fetch(healthUrl(server.port), { headers: { Origin: origin } });

    expect(response.headers.get('access-control-allow-origin')).toBe(origin);
  });

  it('listens on the requested port', async () => {
    const port = await getUnusedPort();

    server = await startServer({ auth, port, mongodbUri: testDatabase.uri });

    expect(server.port).toBe(port);
    await expect(fetch(healthUrl(port))).resolves.toHaveProperty('status', 200);
  });

  it('refuses to start, without listening, when the database is unreachable', async () => {
    const appPort = await getUnusedPort();
    const databasePort = await getUnusedPort();

    const starting = startServer({
      auth,
      port: appPort,
      mongodbUri: `mongodb://127.0.0.1:${databasePort}/unreachable`,
      connectionOptions: { serverSelectionTimeoutMS: 500 },
    });

    await expect(starting).rejects.toThrow(/unable to connect to mongodb/i);
    await expect(fetch(healthUrl(appPort))).rejects.toThrow();
  });

  it('closes the database connection when the port is already in use', async () => {
    const occupied = await occupyPort();

    try {
      const starting = startServer({ auth, port: occupied.port, mongodbUri: testDatabase.uri });

      await expect(starting).rejects.toMatchObject({ code: 'EADDRINUSE' });
      expect(mongoose.connection.readyState).toBe(disconnected);
    } finally {
      await occupied.release();
    }
  });

  it('creates the unique email index before accepting requests', async () => {
    // A database of its own, so no earlier test can already have built the index.
    const mongodbUri = withDatabaseName(testDatabase.uri, `indexes-${randomUUID()}`);

    server = await startServer({ auth, port: 0, mongodbUri });

    const indexes = await UserModel.collection.indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: { email: 1 }, unique: true })]),
    );
  });

  describe('stop', () => {
    it('stops accepting HTTP requests and closes the database connection', async () => {
      const running = await startServer({ auth, port: 0, mongodbUri: testDatabase.uri });

      await running.stop();

      expect(mongoose.connection.readyState).toBe(disconnected);
      await expect(fetch(healthUrl(running.port))).rejects.toThrow();
    });
  });
});
