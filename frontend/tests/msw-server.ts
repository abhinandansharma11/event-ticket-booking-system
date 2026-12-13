import { setupServer } from 'msw/node';
import { config } from '../src/config/env';

/** HTTP mock server for tests only; each test adds the handlers it needs with server.use(). */
export const server = setupServer();

/** The API base URL the app is configured with in tests (see vite.config.ts). */
export const API = config.apiBaseUrl;
