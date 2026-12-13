import { randomUUID } from 'node:crypto';
import { loadConfig } from '../../../src/config/env';
import { generateJwtSecret } from '../../helpers/fixtures/auth-settings';

const LOCAL_MONGODB_URI = 'mongodb://127.0.0.1:27017/event-ticket-booking-dev';
const MIN_JWT_SECRET_LENGTH = 32;

/** Builds a valid environment; each test overrides only the variable it is about. */
function buildEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    NODE_ENV: 'development',
    PORT: '4000',
    MONGODB_URI: LOCAL_MONGODB_URI,
    JWT_SECRET: generateJwtSecret(),
    JWT_EXPIRES_IN_SECONDS: '3600',
    ...overrides,
  };
}

describe('loadConfig', () => {
  it('maps valid environment variables to typed configuration', () => {
    const jwtSecret = generateJwtSecret();
    const config = loadConfig(
      buildEnv({
        NODE_ENV: 'production',
        PORT: '8080',
        JWT_SECRET: jwtSecret,
        JWT_EXPIRES_IN_SECONDS: '900',
      }),
    );

    expect(config).toEqual({
      nodeEnv: 'production',
      port: 8080,
      mongodbUri: LOCAL_MONGODB_URI,
      auth: { jwtSecret, jwtExpiresInSeconds: 900 },
      corsOrigins: [],
    });
  });

  describe('CORS_ORIGINS', () => {
    const corsOrigins = (value: string | undefined) =>
      loadConfig(buildEnv({ CORS_ORIGINS: value })).corsOrigins;

    it.each([undefined, '', '   '])('allows no cross-origin requests when it is %p', (value) => {
      expect(corsOrigins(value)).toEqual([]);
    });

    it.each<[string, string[]]>([
      ['http://localhost:5173', ['http://localhost:5173']],
      [
        'https://tickets.example.com,http://localhost:5173',
        ['https://tickets.example.com', 'http://localhost:5173'],
      ],
      [
        ' https://tickets.example.com , http://localhost:5173 ,',
        ['https://tickets.example.com', 'http://localhost:5173'],
      ],
      ['https://tickets.example.com/', ['https://tickets.example.com']],
      ['HTTPS://Tickets.Example.COM', ['https://tickets.example.com']],
      ['https://tickets.example.com:443', ['https://tickets.example.com']],
      ['http://[::1]:5173/', ['http://[::1]:5173']],
      ['https://tickets.example.com,https://tickets.example.com/', ['https://tickets.example.com']],
    ])('reads %p as the origins %p', (value, expected) => {
      expect(corsOrigins(value)).toEqual(expected);
    });

    it.each([
      ['a wildcard', '*'],
      ['a hostname with a percent-encoded wildcard', 'https://%2A.tickets.example.com'],
      ['an origin without a scheme', 'localhost:5173'],
      ['a non-web scheme', 'ftp://files.example.com'],
      ['an origin with an out-of-range port', 'https://tickets.example.com:65536'],
      ['an origin with a path', 'https://tickets.example.com/app'],
      ['an origin with a path that normalizes to the root', 'https://tickets.example.com/app/..'],
      ['an origin with a query', 'https://tickets.example.com?x=1'],
      ['an origin with an empty query', 'https://tickets.example.com?'],
      ['an origin with an empty fragment', 'https://tickets.example.com#'],
      ['an origin with credentials', 'https://user:secret@tickets.example.com'],
      ['an origin with empty user info', 'https://@tickets.example.com'],
      ['an origin with a malformed scheme separator', 'https:/tickets.example.com'],
      ['an origin with a trailing backslash', 'https://tickets.example.com\\'],
      ['text that is not a URL', 'tickets'],
      ['a list with one invalid entry', 'https://tickets.example.com,*'],
    ])('rejects %s', (_case, value) => {
      expect(() => loadConfig(buildEnv({ CORS_ORIGINS: value }))).toThrow(/CORS_ORIGINS/);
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

  describe('JWT_SECRET', () => {
    it.each([
      ['the minimum length', 'k'.repeat(MIN_JWT_SECRET_LENGTH)],
      ['a long random value', generateJwtSecret()],
    ])('accepts %s', (_case, secret) => {
      expect(loadConfig(buildEnv({ JWT_SECRET: secret })).auth.jwtSecret).toBe(secret);
    });

    it.each([
      ['one character too short', 'k'.repeat(MIN_JWT_SECRET_LENGTH - 1)],
      ['empty', ''],
    ])('rejects a secret that is %s', (_case, secret) => {
      expect(() => loadConfig(buildEnv({ JWT_SECRET: secret }))).toThrow(/JWT_SECRET/);
    });

    it('is required', () => {
      expect(() => loadConfig(buildEnv({ JWT_SECRET: undefined }))).toThrow(/JWT_SECRET/);
    });

    it('never includes the secret in the error message', () => {
      const tooShortSecret = `s-${randomUUID().slice(0, 20)}`;

      const load = () => loadConfig(buildEnv({ JWT_SECRET: tooShortSecret }));

      expect(load).toThrow(/JWT_SECRET/);
      expect(load).not.toThrow(tooShortSecret);
    });
  });

  describe('JWT_EXPIRES_IN_SECONDS', () => {
    it.each([
      ['1', 1],
      ['900', 900],
      ['86400', 86_400],
    ])('accepts %s as %d seconds', (raw, seconds) => {
      const config = loadConfig(buildEnv({ JWT_EXPIRES_IN_SECONDS: raw }));

      expect(config.auth.jwtExpiresInSeconds).toBe(seconds);
    });

    it.each(['0', '-60', '1.5', '1h', 'abc', ''])('rejects %p', (raw) => {
      expect(() => loadConfig(buildEnv({ JWT_EXPIRES_IN_SECONDS: raw }))).toThrow(
        /JWT_EXPIRES_IN_SECONDS/,
      );
    });

    it('is required', () => {
      expect(() => loadConfig(buildEnv({ JWT_EXPIRES_IN_SECONDS: undefined }))).toThrow(
        /JWT_EXPIRES_IN_SECONDS/,
      );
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
