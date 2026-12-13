/**
 * Run Jest through the npm scripts (`npm test`), not `npx jest`.
 *
 * The scripts start Node with `--experimental-vm-modules` because the MongoDB driver (v7)
 * loads Node's `os` module with a dynamic `import()` when building its connection handshake.
 * Jest executes code in a `vm` sandbox where dynamic `import()` throws unless that flag is set;
 * the driver then sends an incomplete handshake, the server rejects it, and every connection
 * hangs until server selection times out.
 *
 * @type {import('jest').Config}
 */
module.exports = {
  testEnvironment: 'node',
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }],
  },
  roots: ['<rootDir>/src', '<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  globalSetup: '<rootDir>/tests/global-setup.ts',
  clearMocks: true,
  collectCoverageFrom: [
    'src/**/*.ts',
    // Process entry point: only wires the app to a port, exercised by running the server.
    '!src/server.ts',
    // Command-line entry points: exercised by running them as separate processes.
    '!src/scripts/**',
  ],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'text-summary', 'lcov'],
};
