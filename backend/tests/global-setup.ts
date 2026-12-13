import { MongoBinary } from 'mongodb-memory-server';

/**
 * Runs once, before any test worker starts: makes sure the mongod binary is downloaded.
 *
 * Normally `npm install` downloads it. When it is missing (cleared cache, `--ignore-scripts`),
 * each test file would otherwise try to download it at the same time, and the workers fail
 * while competing for the download lock. Returns immediately when the binary already exists.
 */
export default async function globalSetup(): Promise<void> {
  await MongoBinary.getPath();
}
