import { createServer } from 'node:net';

/**
 * Asks the operating system for a free TCP port, then releases it.
 *
 * Used to build addresses where nothing is listening (an unreachable database)
 * or to pick a port for the HTTP server without hardcoding one.
 */
export function getUnusedPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      if (address === null || typeof address === 'string') {
        probe.close();
        reject(new Error('Could not determine a free TCP port'));
        return;
      }
      probe.close(() => resolve(address.port));
    });
  });
}

export interface OccupiedPort {
  readonly port: number;
  release(): Promise<void>;
}

/**
 * Binds an OS-assigned port and keeps it bound until released, to simulate
 * "address already in use". It binds every interface, exactly as the API server
 * does, so the conflict is detected the same way on Windows and Linux.
 */
export function occupyPort(): Promise<OccupiedPort> {
  return new Promise((resolve, reject) => {
    const blocker = createServer();
    blocker.on('error', reject);
    blocker.listen(0, () => {
      const address = blocker.address();
      if (address === null || typeof address === 'string') {
        blocker.close();
        reject(new Error('Could not determine the occupied TCP port'));
        return;
      }
      resolve({
        port: address.port,
        release: () =>
          new Promise<void>((done, fail) =>
            blocker.close((error) => (error ? fail(error) : done())),
          ),
      });
    });
  });
}
