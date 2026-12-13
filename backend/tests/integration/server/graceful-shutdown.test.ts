import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { generateJwtSecret } from '../../helpers/fixtures/auth-settings';
import { getUnusedPort } from '../../helpers/network';
import { startTestDatabase, type TestDatabase } from '../../helpers/test-database';

const BACKEND_ROOT = path.resolve(__dirname, '../../..');
const STARTUP_TIMEOUT_MS = 60_000;

/**
 * Windows has no POSIX signals: child.kill('SIGTERM') terminates the process immediately,
 * so graceful shutdown can only be observed on Linux and macOS (CI and the Render host).
 */
const describeOnPosix = process.platform === 'win32' ? describe.skip : describe;

describeOnPosix('server entry point (smoke test)', () => {
  let testDatabase: TestDatabase;
  let child: ChildProcess | undefined;

  beforeAll(async () => {
    testDatabase = await startTestDatabase();
  }, 120_000);

  afterEach(() => {
    // Never leave a server process behind, even when an assertion failed mid-test.
    if (child && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    child = undefined;
  });

  afterAll(async () => {
    await testDatabase.stop();
  });

  it(
    'shuts down gracefully and exits with code 0 on SIGTERM',
    async () => {
      const port = await getUnusedPort();
      const running = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
        cwd: BACKEND_ROOT,
        env: {
          ...process.env,
          NODE_ENV: 'test',
          PORT: String(port),
          MONGODB_URI: testDatabase.uri,
          JWT_SECRET: generateJwtSecret(),
          JWT_EXPIRES_IN_SECONDS: '3600',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      child = running;
      const output = collectOutput(running);
      const exited = once(running, 'exit') as Promise<[number | null, NodeJS.Signals | null]>;

      await output.waitFor(/listening on port/);
      const response = await fetch(`http://127.0.0.1:${port}/api/health`);
      expect(response.status).toBe(200);

      running.kill('SIGTERM');
      const [exitCode, signal] = await exited;

      expect({ exitCode, signal }).toEqual({ exitCode: 0, signal: null });
      expect(output.text()).toMatch(/SIGTERM received/);
      await expect(fetch(`http://127.0.0.1:${port}/api/health`)).rejects.toThrow();
    },
    STARTUP_TIMEOUT_MS,
  );
});

/** Collects stdout and stderr so a failing test shows what the server printed. */
function collectOutput(server: ChildProcess) {
  let text = '';
  const listeners = new Set<() => void>();
  const append = (chunk: Buffer) => {
    text += chunk.toString();
    listeners.forEach((listener) => listener());
  };
  server.stdout?.on('data', append);
  server.stderr?.on('data', append);

  return {
    text: () => text,
    waitFor: (pattern: RegExp) =>
      new Promise<void>((resolve, reject) => {
        const check = () => {
          if (pattern.test(text)) {
            cleanup();
            resolve();
          }
        };
        const onExit = () => {
          cleanup();
          reject(new Error(`Server exited before printing ${pattern}. Output:\n${text}`));
        };
        const cleanup = () => {
          listeners.delete(check);
          server.off('exit', onExit);
        };
        listeners.add(check);
        server.once('exit', onExit);
        check();
      }),
  };
}
