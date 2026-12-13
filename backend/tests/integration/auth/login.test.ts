import bcrypt from 'bcryptjs';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import mongoose from 'mongoose';
import request, { type Response } from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../../src/app';
import { connectToDatabase, disconnectFromDatabase } from '../../../src/db/connection';
import { buildAuthSettings, generateJwtSecret } from '../../helpers/fixtures/auth-settings';
import { buildRegistration, type RegistrationDetails } from '../../helpers/fixtures/users';
import { startTestDatabase, type TestDatabase } from '../../helpers/test-database';

const LOGIN_URL = '/api/auth/login';
const REGISTER_URL = '/api/auth/register';

const usersCollection = () => mongoose.connection.collection('users');

interface ResponseBody {
  token: string;
  user: { id: string; name: string; email: string; role: string };
  error: { code: string; message: string; details: { field: string; message: string }[] };
}
const bodyOf = (response: Response) => response.body as ResponseBody;

describe('POST /api/auth/login', () => {
  const auth = buildAuthSettings();
  const app = createApp({ auth });
  let testDatabase: TestDatabase;

  const login = (body: object, target: Express = app) => request(target).post(LOGIN_URL).send(body);

  /** Registers through the real endpoint, so login is tested against genuinely stored users. */
  const registerUser = async (details: RegistrationDetails = buildRegistration()) => {
    const response = await request(app).post(REGISTER_URL).send(details);
    expect(response.status).toBe(201);
    return { ...details, id: bodyOf(response).user.id };
  };

  /** Admins cannot self-register, so one is stored directly, as a seed script would. */
  const storeAdmin = async (details: RegistrationDetails = buildRegistration()) => {
    const { insertedId } = await usersCollection().insertOne({
      name: details.name,
      email: details.email,
      passwordHash: await bcrypt.hash(details.password, 10),
      role: 'admin',
    });
    return { ...details, id: insertedId.toString() };
  };

  beforeAll(async () => {
    testDatabase = await startTestDatabase();
    await connectToDatabase(testDatabase.uri);
    await mongoose.connection.syncIndexes();
  }, 120_000);

  afterEach(async () => {
    await usersCollection().deleteMany({});
  });

  afterAll(async () => {
    await disconnectFromDatabase();
    await testDatabase.stop();
  });

  describe('with valid credentials', () => {
    it('returns 200 with an access token and the public user profile', async () => {
      const user = await registerUser();

      const response = await login({ email: user.email, password: user.password });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        token: expect.any(String) as string,
        user: { id: user.id, name: user.name, email: user.email, role: 'user' },
      });
    });

    it('issues an HS256 token signed with the configured secret', async () => {
      const user = await registerUser();

      const { token } = bodyOf(await login({ email: user.email, password: user.password }));

      expect(jwt.decode(token, { complete: true })?.header.alg).toBe('HS256');
      expect(() => jwt.verify(token, auth.jwtSecret, { algorithms: ['HS256'] })).not.toThrow();
      expect(() => jwt.verify(token, generateJwtSecret(), { algorithms: ['HS256'] })).toThrow(
        jwt.JsonWebTokenError,
      );
    });

    it('identifies the user and their role, and nothing more', async () => {
      const user = await registerUser();
      const before = Math.floor(Date.now() / 1000);

      const { token } = bodyOf(await login({ email: user.email, password: user.password }));

      const after = Math.ceil(Date.now() / 1000);
      const payload = jwt.verify(token, auth.jwtSecret) as JwtPayload;
      expect(payload).toEqual({
        sub: user.id,
        role: 'user',
        iat: expect.any(Number) as number,
        exp: expect.any(Number) as number,
      });
      expect(payload.iat).toBeGreaterThanOrEqual(before);
      expect(payload.iat).toBeLessThanOrEqual(after);
    });

    it('carries the admin role for an administrator', async () => {
      const admin = await storeAdmin();

      const response = await login({ email: admin.email, password: admin.password });

      expect(response.status).toBe(200);
      expect(bodyOf(response).user.role).toBe('admin');
      const payload = jwt.verify(bodyOf(response).token, auth.jwtSecret) as JwtPayload;
      expect(payload).toMatchObject({ sub: admin.id, role: 'admin' });
    });

    it.each([60, 900, 7_200])(
      'expires the token after the configured %d seconds',
      async (jwtExpiresInSeconds) => {
        const settings = buildAuthSettings({ jwtExpiresInSeconds });
        const user = await registerUser();

        const response = await login(
          { email: user.email, password: user.password },
          createApp({ auth: settings }),
        );

        const payload = jwt.verify(bodyOf(response).token, settings.jwtSecret) as JwtPayload;
        expect(payload.exp! - payload.iat!).toBe(jwtExpiresInSeconds);
      },
    );

    it('accepts the email in any letter case and with surrounding spaces', async () => {
      const user = await registerUser();

      const response = await login({
        email: `  ${user.email.toUpperCase()}  `,
        password: user.password,
      });

      expect(response.status).toBe(200);
      expect(bodyOf(response).user.id).toBe(user.id);
    });

    it('never returns the password, its hash or the signing secret', async () => {
      const user = await registerUser();

      const response = await login({ email: user.email, password: user.password });

      const stored = await usersCollection().findOne({ email: user.email });
      expect(response.status).toBe(200);
      expect(response.text).not.toContain(user.password);
      expect(response.text).not.toContain(stored?.passwordHash as string);
      expect(response.text).not.toContain(auth.jwtSecret);
      expect(Object.keys(bodyOf(response).user).sort()).toEqual(['email', 'id', 'name', 'role']);
    });
  });

  describe('with wrong credentials', () => {
    const expectInvalidCredentials = (response: Response) => {
      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        error: { code: 'INVALID_CREDENTIALS', message: expect.any(String) as string },
      });
    };

    it('returns 401 for an incorrect password', async () => {
      const user = await registerUser();

      expectInvalidCredentials(await login({ email: user.email, password: `${user.password}!` }));
    });

    it('returns 401 for an email that is not registered', async () => {
      const stranger = buildRegistration();

      expectInvalidCredentials(await login({ email: stranger.email, password: stranger.password }));
    });

    it('treats the password as case-sensitive', async () => {
      const user = await registerUser(buildRegistration({ password: 'Correct-Horse-Battery' }));

      expectInvalidCredentials(
        await login({ email: user.email, password: 'correct-horse-battery' }),
      );
    });

    it("rejects another user's password", async () => {
      const [first, second] = [await registerUser(), await registerUser()];

      expectInvalidCredentials(await login({ email: first.email, password: second.password }));
    });

    // bcrypt only reads the first 72 bytes: a longer guess must not match a 72-byte password.
    it('rejects a password that only shares the first 72 bytes', async () => {
      const user = await registerUser(buildRegistration({ password: 'p'.repeat(72) }));

      expectInvalidCredentials(await login({ email: user.email, password: 'p'.repeat(73) }));
    });

    it('gives the same response whether the account exists or not', async () => {
      const user = await registerUser();

      const wrongPassword = await login({ email: user.email, password: `${user.password}x` });
      const unknownEmail = await login({
        email: buildRegistration().email,
        password: user.password,
      });

      expect(wrongPassword.status).toBe(401);
      expect(unknownEmail.status).toBe(wrongPassword.status);
      expect(unknownEmail.body).toEqual(wrongPassword.body);
    });

    it('does not return a token or reveal the password or its hash', async () => {
      const user = await registerUser();
      const guess = `${user.password}-wrong`;

      const response = await login({ email: user.email, password: guess });

      const stored = await usersCollection().findOne({ email: user.email });
      expect(response.status).toBe(401);
      expect(response.body).not.toHaveProperty('token');
      expect(response.text).not.toContain(guess);
      expect(response.text).not.toContain(stored?.passwordHash as string);
      expect(response.text).not.toContain(auth.jwtSecret);
    });
  });

  describe('with missing or invalid input', () => {
    const valid = { email: buildRegistration().email, password: buildRegistration().password };

    it.each<[string, object, string]>([
      ['the email is missing', { password: valid.password }, 'email'],
      ['the email is not an email address', { ...valid, email: 'not-an-email' }, 'email'],
      ['the email is not a string', { ...valid, email: 42 }, 'email'],
      ['the password is missing', { email: valid.email }, 'password'],
      ['the password is empty', { ...valid, password: '' }, 'password'],
      ['the password is not a string', { ...valid, password: ['secret'] }, 'password'],
    ])('returns 400 when %s', async (_case, body, field) => {
      const response = await login(body);

      expect(response.status).toBe(400);
      expect(bodyOf(response).error).toMatchObject({ code: 'VALIDATION_ERROR' });
      expect(bodyOf(response).error.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field })]),
      );
      expect(response.body).not.toHaveProperty('token');
    });

    it('returns 400 listing both fields for an empty body', async () => {
      const response = await login({});

      expect(response.status).toBe(400);
      const fields = bodyOf(response).error.details.map((detail) => detail.field);
      expect(fields).toEqual(expect.arrayContaining(['email', 'password']));
    });
  });
});
