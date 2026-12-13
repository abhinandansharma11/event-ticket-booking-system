import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectToDatabase, disconnectFromDatabase } from '../../../src/db/connection';
import { buildRegistration, type RegistrationDetails } from '../../helpers/fixtures/users';
import { startTestDatabase, type TestDatabase } from '../../helpers/test-database';

const BACKEND_ROOT = path.resolve(__dirname, '../../..');
const SCRIPT_TIMEOUT_MS = 60_000;
const BCRYPT_HASH = /\$2[aby]\$\d{2}\$/;

const usersCollection = () => mongoose.connection.collection('users');

interface ScriptRun {
  exitCode: number | null;
  output: string;
}

describe('seed-admin command', () => {
  let testDatabase: TestDatabase;

  /** Runs the seed script as `npm run seed:admin` would, with only the given variables. */
  const runSeedScript = async (env: Record<string, string | undefined>): Promise<ScriptRun> => {
    const child = spawn(process.execPath, ['--import', 'tsx', 'src/scripts/seed-admin.ts'], {
      cwd: BACKEND_ROOT,
      env: { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
    const [exitCode] = (await once(child, 'exit')) as [number | null];
    return { exitCode, output };
  };

  const seedEnv = (admin: RegistrationDetails) => ({
    MONGODB_URI: testDatabase.uri,
    ADMIN_NAME: admin.name,
    ADMIN_EMAIL: admin.email,
    ADMIN_PASSWORD: admin.password,
  });

  /** Nothing secret may ever be printed: not the password, any hash, or the connection string. */
  const expectNoSecrets = async (run: ScriptRun, admin: RegistrationDetails) => {
    expect(run.output).not.toContain(admin.password);
    expect(run.output).not.toMatch(BCRYPT_HASH);
    expect(run.output).not.toContain(testDatabase.uri);
    const stored = await usersCollection().findOne({ email: admin.email });
    if (stored) expect(run.output).not.toContain(stored.passwordHash as string);
  };

  beforeAll(async () => {
    testDatabase = await startTestDatabase();
    await connectToDatabase(testDatabase.uri);
  }, 120_000);

  afterEach(async () => {
    await usersCollection().deleteMany({});
  });

  afterAll(async () => {
    await disconnectFromDatabase();
    await testDatabase.stop();
  });

  it('is available as the npm script "seed:admin", separate from server start-up', () => {
    const { scripts } = JSON.parse(
      readFileSync(path.join(BACKEND_ROOT, 'package.json'), 'utf8'),
    ) as { scripts: Record<string, string> };

    expect(scripts['seed:admin']).toMatch(/seed-admin/);
    expect(scripts.start).not.toMatch(/seed/);
    expect(scripts.dev).not.toMatch(/seed/);
  });

  it(
    'creates the admin, reports it and exits with code 0',
    async () => {
      const admin = buildRegistration();

      const run = await runSeedScript(seedEnv(admin));

      expect(run.exitCode).toBe(0);
      expect(run.output).toMatch(/admin account created/i);
      expect(run.output).toContain(admin.email);
      expect(await usersCollection().findOne({ email: admin.email })).toMatchObject({
        role: 'admin',
      });
      await expectNoSecrets(run, admin);
    },
    SCRIPT_TIMEOUT_MS,
  );

  it(
    'succeeds without changes when run again',
    async () => {
      const admin = buildRegistration();
      await runSeedScript(seedEnv(admin));

      const run = await runSeedScript(seedEnv(admin));

      expect(run.exitCode).toBe(0);
      expect(run.output).toMatch(/already exists/i);
      expect(await usersCollection().countDocuments({ email: admin.email })).toBe(1);
      await expectNoSecrets(run, admin);
    },
    SCRIPT_TIMEOUT_MS,
  );

  it(
    'fails with code 1 instead of promoting an existing regular user',
    async () => {
      const admin = buildRegistration();
      await usersCollection().insertOne({
        name: admin.name,
        email: admin.email,
        passwordHash: await bcrypt.hash(admin.password, 4),
        role: 'user',
      });

      const run = await runSeedScript(seedEnv(admin));

      expect(run.exitCode).toBe(1);
      expect(run.output).toMatch(/already registered as a regular user/i);
      expect(await usersCollection().countDocuments({ role: 'admin' })).toBe(0);
      await expectNoSecrets(run, admin);
    },
    SCRIPT_TIMEOUT_MS,
  );

  it(
    'fails with code 1, naming the problem, when the configuration is invalid',
    async () => {
      const admin = buildRegistration({ password: 'Sh0rt!' });

      const run = await runSeedScript({ ...seedEnv(admin), ADMIN_NAME: undefined });

      expect(run.exitCode).toBe(1);
      expect(run.output).toMatch(/ADMIN_NAME/);
      expect(run.output).toMatch(/ADMIN_PASSWORD/);
      expect(await usersCollection().countDocuments()).toBe(0);
      await expectNoSecrets(run, admin);
    },
    SCRIPT_TIMEOUT_MS,
  );
});
