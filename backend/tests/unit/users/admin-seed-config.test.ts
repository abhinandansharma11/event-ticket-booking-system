import { parseAdminSeedConfig } from '../../../src/modules/users/admin-seed';
import { buildRegistration } from '../../helpers/fixtures/users';

const MONGODB_URI = 'mongodb+srv://cluster0.example.mongodb.net/events';

/** A valid seed environment built from fresh details; tests override one variable each. */
function buildSeedEnv(overrides: Record<string, string | undefined> = {}) {
  const admin = buildRegistration();
  return {
    MONGODB_URI,
    ADMIN_NAME: admin.name,
    ADMIN_EMAIL: admin.email,
    ADMIN_PASSWORD: admin.password,
    ...overrides,
  };
}

describe('parseAdminSeedConfig', () => {
  it('maps the environment to the connection string and admin details', () => {
    const env = buildSeedEnv();

    expect(parseAdminSeedConfig(env)).toEqual({
      mongodbUri: MONGODB_URI,
      admin: { name: env.ADMIN_NAME, email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD },
    });
  });

  it('normalises the email and name like registration does', () => {
    const env = buildSeedEnv();

    const { admin } = parseAdminSeedConfig({
      ...env,
      ADMIN_NAME: `  ${env.ADMIN_NAME}  `,
      ADMIN_EMAIL: `  ${env.ADMIN_EMAIL.toUpperCase()}  `,
    });

    expect(admin).toMatchObject({ name: env.ADMIN_NAME, email: env.ADMIN_EMAIL });
  });

  it('does not require the web server variables (PORT, JWT_SECRET)', () => {
    const env = buildSeedEnv({ PORT: undefined, JWT_SECRET: undefined });

    expect(() => parseAdminSeedConfig(env)).not.toThrow();
  });

  it.each([
    ['ADMIN_NAME is missing', { ADMIN_NAME: undefined }, 'ADMIN_NAME'],
    ['ADMIN_NAME is blank', { ADMIN_NAME: '   ' }, 'ADMIN_NAME'],
    ['ADMIN_EMAIL is missing', { ADMIN_EMAIL: undefined }, 'ADMIN_EMAIL'],
    ['ADMIN_EMAIL is not an email address', { ADMIN_EMAIL: 'admin-at-example' }, 'ADMIN_EMAIL'],
    ['ADMIN_PASSWORD is missing', { ADMIN_PASSWORD: undefined }, 'ADMIN_PASSWORD'],
    ['ADMIN_PASSWORD is 7 characters', { ADMIN_PASSWORD: 'Ab1-xyz' }, 'ADMIN_PASSWORD'],
    ['ADMIN_PASSWORD is over 72 bytes', { ADMIN_PASSWORD: 'é'.repeat(37) }, 'ADMIN_PASSWORD'],
    ['MONGODB_URI is missing', { MONGODB_URI: undefined }, 'MONGODB_URI'],
    ['MONGODB_URI is not a MongoDB URI', { MONGODB_URI: 'https://example.test' }, 'MONGODB_URI'],
  ])('rejects the configuration when %s', (_case, overrides, variable) => {
    expect(() => parseAdminSeedConfig(buildSeedEnv(overrides))).toThrow(
      new RegExp(`Invalid admin seed configuration[\\s\\S]*${variable}`),
    );
  });

  it('reports every invalid variable at once', () => {
    const load = () =>
      parseAdminSeedConfig(buildSeedEnv({ ADMIN_EMAIL: undefined, ADMIN_PASSWORD: 'short' }));

    expect(load).toThrow(/ADMIN_EMAIL/);
    expect(load).toThrow(/ADMIN_PASSWORD/);
  });

  it('never includes the password or connection string in the error message', () => {
    const tooShortPassword = 'Zq9-xy1';
    const secretUri = 'ftp://admin:Hunter2-uri-secret@db.example.test';

    const load = () =>
      parseAdminSeedConfig(
        buildSeedEnv({ ADMIN_PASSWORD: tooShortPassword, MONGODB_URI: secretUri }),
      );

    expect(load).toThrow(/ADMIN_PASSWORD/);
    expect(load).not.toThrow(tooShortPassword);
    expect(load).not.toThrow('Hunter2-uri-secret');
  });
});
