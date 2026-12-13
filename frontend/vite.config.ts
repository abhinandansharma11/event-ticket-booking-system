import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { parseConfig } from './src/config/parse-config';

export default defineConfig(({ command, mode }) => {
  // A production bundle without a valid API URL would load as a blank page, so the build
  // checks it up front with the same rules the app applies at startup.
  if (command === 'build') parseConfig(loadEnv(mode, process.cwd(), 'VITE_'));

  return {
    plugins: [react(), tailwindcss()],
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./tests/setup.ts'],
      // Tests must never reach a real backend; unhandled requests fail (see tests/setup.ts).
      env: { VITE_API_BASE_URL: 'http://api.test' },
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}'],
        // The entry point only mounts the app into the page.
        exclude: ['src/main.tsx', 'src/**/*.d.ts'],
        reporter: ['text', 'html', 'lcov'],
      },
    },
  };
});
