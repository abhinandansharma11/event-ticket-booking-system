import { randomUUID } from 'node:crypto';
import { loadConfig } from '../../../src/config/env';

const LOCAL_MONGODB_URI = 'mongodb://127.0.0.1:27017/event-ticket-booking-dev';

/** Builds a valid environment; each test overrides only the variable it is about. */
function buildEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    NODE_ENV: 'development',
    PORT: '4000',
    MONGODB_URI: LOCAL_MONGODB_URI,
    ...overrides,
  };
}

describe('loadConfig', () => {
  it('maps valid environment variables to typed configuration', () => {
    const config = loadConfig(buildEnv({ NODE_ENV: 'production', PORT: '8080' }));

    expect(config).toEqual({
      nodeEnv: 'production',
      port: 8080,
      mongodbUri: LOCAL_MONGODB_URI,
    });
  });

  describe('NODE_ENV', () => {
    it.each(['development', 'test', 'production'])('accepts %s', (nodeEnv) => {
      expect(loadConfig(buildEnv({ NODE_ENV: nodeEnv })).nodeEnv).toBe(nodeEnv);
    });

    it('defaults to development when not set', () => {
      expect(loadConfig(buildEnv({ NODE_ENV: undefined })).nodeEnv).toBe('development');
    });

    it('rejects an unknown environment name', () => {
      expect(() => loadConfig(buildEnv({ NODE_ENV: 'staging' }))).toThrow(/NODE_ENV/);
    });
  });

  describe('PORT', () => {
    it.each([
      ['1', 1],
      ['3000', 3000],
      ['65535', 65535],
    ])('accepts %s as port %d', (rawPort, expectedPort) => {
      expect(loadConfig(buildEnv({ PORT: rawPort })).port).toBe(expectedPort);
    });

    it.each(['0', '65536', '-1', '3.5', 'abc', ''])('rejects %p', (rawPort) => {
      expect(() => loadConfig(buildEnv({ PORT: rawPort }))).toThrow(/PORT/);
    });

    it('is required', () => {
      expect(() => loadConfig(buildEnv({ PORT: undefined }))).toThrow(/PORT/);
    });
  });

  describe('MONGODB_URI', () => {
    it.each([
      'mongodb://localhost:27017/events',
      'mongodb://db-1.internal:27017,db-2.internal:27017/events?replicaSet=rs0',
      'mongodb+srv://cluster0.example.mongodb.net/events?retryWrites=true&w=majority',
    ])('accepts %s', (uri) => {
      expect(loadConfig(buildEnv({ MONGODB_URI: uri })).mongodbUri).toBe(uri);
    });

    it.each([
      '',
      'localhost:27017/events',
      'http://localhost:27017',
      'postgres://localhost/events',
    ])('rejects %p', (uri) => {
      expect(() => loadConfig(buildEnv({ MONGODB_URI: uri }))).toThrow(/MONGODB_URI/);
    });

    it('is required', () => {
      expect(() => loadConfig(buildEnv({ MONGODB_URI: undefined }))).toThrow(/MONGODB_URI/);
    });
  });

  it('reports every invalid variable in a single error', () => {
    const load = () => loadConfig(buildEnv({ PORT: 'abc', MONGODB_URI: undefined }));

    expect(load).toThrow(/PORT/);
    expect(load).toThrow(/MONGODB_URI/);
  });

  it('never includes the rejected values in the error message', () => {
    const secret = `secret-${randomUUID()}`;

    const load = () =>
      loadConfig(buildEnv({ MONGODB_URI: `ftp://admin:${secret}@db.example.net` }));

    expect(load).toThrow(/MONGODB_URI/);
    expect(load).not.toThrow(secret);
  });
});
