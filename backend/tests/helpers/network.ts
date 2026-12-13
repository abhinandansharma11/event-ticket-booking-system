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
