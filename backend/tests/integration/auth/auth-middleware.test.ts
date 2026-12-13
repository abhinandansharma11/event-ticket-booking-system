import { generateKeyPairSync } from 'node:crypto';
import bcrypt from 'bcryptjs';
import express from 'express';
import jwt, { type SignOptions } from 'jsonwebtoken';
import mongoose, { Types } from 'mongoose';
import request, { type Response } from 'supertest';
import { createApp } from '../../../src/app';
import { connectToDatabase, disconnectFromDatabase } from '../../../src/db/connection';
import { errorHandler } from '../../../src/http/error-handler';
import {
  authenticate,
  getAuthenticatedUser,
  requireRole,
} from '../../../src/modules/auth/auth.middleware';
import { buildAuthSettings, generateJwtSecret } from '../../helpers/fixtures/auth-settings';
import { buildRegistration, type RegistrationDetails } from '../../helpers/fixtures/users';
import { startTestDatabase, type TestDatabase } from '../../helpers/test-database';

const usersCollection = () => mongoose.connection.collection('users');

interface WhoAmIBody {
  user: { id: string; name: string; email: string; role: string };
}

/** Rewrites a token's payload but keeps its original signature, as an attacker would. */
function tamperWithPayload(token: string, changes: Record<string, unknown>): string {
  const [header, payload, signature] = token.split('.');
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as object;
  const forged = Buffer.from(JSON.stringify({ ...claims, ...changes })).toString('base64url');
  return [header, forged, signature].join('.');
}

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('authentication and authorisation middleware', () => {
  const auth = buildAuthSettings();
  let testDatabase: TestDatabase;

  /** The real API, used only to register users and log them in. */
  const api = createApp({ auth });

  /** Test-only routes that exercise the middleware exactly as feature routes will. */
  const routes = express();
  routes.use(express.json());
  routes.get('/whoami', authenticate(auth), (_req, res) => {
    res.json({ user: getAuthenticatedUser(res) });
  });
  routes.all('/admin-only', authenticate(auth), requireRole('admin'), (_req, res) => {
    res.json({ user: getAuthenticatedUser(res) });
  });
  routes.use(errorHandler);

  const whoAmI = (authorization?: string) => {
    const call = request(routes).get('/whoami');
    return authorization === undefined ? call : call.set('Authorization', authorization);
  };
  const adminOnly = (token: string) =>
    request(routes).get('/admin-only').set('Authorization', `Bearer ${token}`);

  const registerAndLogin = async (details: RegistrationDetails = buildRegistration()) => {
    const registered = await request(api).post('/api/auth/register').send(details);
    expect(registered.status).toBe(201);
    return logIn(details);
  };

  /** Admins cannot self-register, so one is stored directly, as a seed script would. */
  const storeAdminAndLogin = async (details: RegistrationDetails = buildRegistration()) => {
    await usersCollection().insertOne({
      name: details.name,
      email: details.email,
      passwordHash: await bcrypt.hash(details.password, 10),
      role: 'admin',
    });
    return logIn(details);
  };

  const logIn = async ({ email, password }: RegistrationDetails) => {
    const response = await request(api).post('/api/auth/login').send({ email, password });
    expect(response.status).toBe(200);
    const body = response.body as { token: string; user: WhoAmIBody['user'] };
    return { token: body.token, user: body.user, email };
  };

  const setRole = (email: string, role: string) =>
    usersCollection().updateOne({ email }, { $set: { role } });

  /** Signs arbitrary claims with the configured secret, unless told otherwise. */
  const sign = (claims: object, options: SignOptions = {}, secret = auth.jwtSecret) =>
    jwt.sign(claims, secret, {
      algorithm: 'HS256',
      expiresIn: auth.jwtExpiresInSeconds,
      ...options,
    });

  const expectError = (response: Response, status: number, code: string) => {
    expect(response.status).toBe(status);
    expect(response.body).toEqual({ error: { code, message: expect.any(String) as string } });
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

  describe('authenticate', () => {
    describe('with a valid Bearer token', () => {
      it('lets the request through and exposes the user to the route handler', async () => {
        const { token, user } = await registerAndLogin();

        const response = await whoAmI(`Bearer ${token}`);

        expect(response.status).toBe(200);
        expect((response.body as WhoAmIBody).user).toEqual(user);
      });

      it('accepts the scheme name in any letter case', async () => {
        const { token } = await registerAndLogin();

        const response = await whoAmI(`bearer ${token}`);

        expect(response.status).toBe(200);
      });

      it('loads the current profile from MongoDB rather than trusting the token', async () => {
        const { token, email } = await registerAndLogin();
        await usersCollection().updateOne({ email }, { $set: { name: 'Renamed After Login' } });

        const response = await whoAmI(`Bearer ${token}`);

        expect(response.status).toBe(200);
        expect((response.body as WhoAmIBody).user.name).toBe('Renamed After Login');
      });

      it('never exposes the password hash to route handlers', async () => {
        const { token } = await registerAndLogin();

        const response = await whoAmI(`Bearer ${token}`);

        expect(response.status).toBe(200);
        expect(Object.keys((response.body as WhoAmIBody).user).sort()).toEqual([
          'email',
          'id',
          'name',
          'role',
        ]);
      });
    });

    it('returns 401 AUTHENTICATION_REQUIRED when the Authorization header is missing', async () => {
      expectError(await whoAmI(), 401, 'AUTHENTICATION_REQUIRED');
    });

    it.each([
      ['an empty header', ''],
      ['the scheme without a token', 'Bearer'],
      ['the scheme followed only by a space', 'Bearer '],
      ['a different scheme', 'Basic dXNlcjpwYXNzd29yZA=='],
      ['a token without a scheme', 'eyJhbGciOiJIUzI1NiJ9.e30.c2lnbmF0dXJl'],
      ['a token that is not a JWT', 'Bearer not-a-jwt'],
      ['three segments of garbage', 'Bearer aaa.bbb.ccc'],
      ['extra text after the token', 'Bearer header.payload.signature extra'],
    ])('returns 401 INVALID_TOKEN for %s', async (_case, header) => {
      expectError(await whoAmI(header), 401, 'INVALID_TOKEN');
    });

    describe('rejects tokens that cannot be trusted', () => {
      it('an expired token', async () => {
        const { user } = await registerAndLogin();
        const expired = sign({ role: user.role }, { subject: user.id, expiresIn: -10 });

        expectError(await whoAmI(`Bearer ${expired}`), 401, 'INVALID_TOKEN');
      });

      it('a token whose payload was edited after signing', async () => {
        const { token } = await registerAndLogin();
        const otherUser = await registerAndLogin();
        const forged = tamperWithPayload(token, { sub: otherUser.user.id });

        expectError(await whoAmI(`Bearer ${forged}`), 401, 'INVALID_TOKEN');
      });

      it('a token whose signature was altered', async () => {
        const { token } = await registerAndLogin();
        const signature = token.slice(token.lastIndexOf('.') + 1);
        const altered = `${token.slice(0, -signature.length)}${[...signature].reverse().join('')}`;

        expectError(await whoAmI(`Bearer ${altered}`), 401, 'INVALID_TOKEN');
      });

      it('a token signed with a different secret', async () => {
        const { user } = await registerAndLogin();
        const token = sign({ role: user.role }, { subject: user.id }, generateJwtSecret());

        expectError(await whoAmI(`Bearer ${token}`), 401, 'INVALID_TOKEN');
      });

      it('an unsigned token (alg "none")', async () => {
        const { user } = await registerAndLogin();
        const now = Math.floor(Date.now() / 1000);
        const unsigned = [
          base64url({ alg: 'none', typ: 'JWT' }),
          base64url({ sub: user.id, role: user.role, iat: now, exp: now + 600 }),
          '',
        ].join('.');

        expectError(await whoAmI(`Bearer ${unsigned}`), 401, 'INVALID_TOKEN');
      });

      it('a token signed with the right secret but another HMAC algorithm (HS512)', async () => {
        const { user } = await registerAndLogin();
        const token = sign({ role: user.role }, { subject: user.id, algorithm: 'HS512' });

        expectError(await whoAmI(`Bearer ${token}`), 401, 'INVALID_TOKEN');
      });

      it('a token signed with an asymmetric algorithm (RS256)', async () => {
        const { user } = await registerAndLogin();
        const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
        const token = jwt.sign({ role: user.role }, privateKey, {
          algorithm: 'RS256',
          subject: user.id,
          expiresIn: 600,
        });

        expectError(await whoAmI(`Bearer ${token}`), 401, 'INVALID_TOKEN');
      });
    });

    describe('rejects tokens without a valid identity', () => {
      it.each<[string, (id: string) => [object, SignOptions]]>([
        ['no subject', () => [{ role: 'user' }, {}]],
        ['a subject that is not a user id', () => [{ role: 'user' }, { subject: 'not-an-id' }]],
        ['no role', (id) => [{}, { subject: id }]],
        ['an unknown role', (id) => [{ role: 'superuser' }, { subject: id }]],
        ['a role that is not a string', (id) => [{ role: ['admin'] }, { subject: id }]],
      ])('a correctly signed token with %s', async (_case, buildClaims) => {
        const { user } = await registerAndLogin();
        const [claims, options] = buildClaims(user.id);

        expectError(await whoAmI(`Bearer ${sign(claims, options)}`), 401, 'INVALID_TOKEN');
      });

      it('a correctly signed token for a user id that never existed', async () => {
        const token = sign({ role: 'user' }, { subject: new Types.ObjectId().toString() });

        expectError(await whoAmI(`Bearer ${token}`), 401, 'INVALID_TOKEN');
      });

      it('the token of a user who has since been deleted', async () => {
        const { token, email } = await registerAndLogin();
        await usersCollection().deleteOne({ email });

        expectError(await whoAmI(`Bearer ${token}`), 401, 'INVALID_TOKEN');
      });
    });

    it('never reveals why a token was rejected or echoes it back', async () => {
      const { user } = await registerAndLogin();
      const expired = sign({ role: user.role }, { subject: user.id, expiresIn: -10 });
      const wrongSecret = sign({ role: user.role }, { subject: user.id }, generateJwtSecret());

      const responses = [await whoAmI(`Bearer ${expired}`), await whoAmI(`Bearer ${wrongSecret}`)];

      expect(responses[0].body).toEqual(responses[1].body);
      for (const response of responses) {
        expectError(response, 401, 'INVALID_TOKEN');
        expect(response.text).not.toMatch(/expired|signature|jwt|secret/i);
        expect(response.text).not.toContain(auth.jwtSecret);
      }
      expect(responses[0].text).not.toContain(expired);
    });
  });

  describe('requireRole("admin")', () => {
    it('lets an administrator through', async () => {
      const { token } = await storeAdminAndLogin();

      const response = await adminOnly(token);

      expect(response.status).toBe(200);
      expect((response.body as WhoAmIBody).user.role).toBe('admin');
    });

    it('returns 403 FORBIDDEN for an authenticated regular user', async () => {
      const { token } = await registerAndLogin();

      expectError(await adminOnly(token), 403, 'FORBIDDEN');
    });

    it('returns 401, not 403, when no token is sent', async () => {
      const response = await request(routes).get('/admin-only');

      expectError(response, 401, 'AUTHENTICATION_REQUIRED');
    });

    describe('privilege escalation', () => {
      it('rejects a regular user token edited to claim the admin role', async () => {
        const { token } = await registerAndLogin();

        const forged = tamperWithPayload(token, { role: 'admin' });

        expectError(await adminOnly(forged), 401, 'INVALID_TOKEN');
      });

      it('ignores role claims sent in the body, query string or headers', async () => {
        const { token } = await registerAndLogin();

        const response = await request(routes)
          .post('/admin-only?role=admin')
          .set('Authorization', `Bearer ${token}`)
          .set('X-User-Role', 'admin')
          .send({ role: 'admin', user: { role: 'admin' } });

        expectError(response, 403, 'FORBIDDEN');
      });

      it("uses the role stored in MongoDB, even when a valid token claims 'admin'", async () => {
        const { user } = await registerAndLogin();
        const claimsAdmin = sign({ role: 'admin' }, { subject: user.id });

        expectError(await adminOnly(claimsAdmin), 403, 'FORBIDDEN');
      });
    });

    describe('role changes after login', () => {
      it('denies a demoted administrator whose token still says admin', async () => {
        const { token, email } = await storeAdminAndLogin();
        await setRole(email, 'user');

        expectError(await adminOnly(token), 403, 'FORBIDDEN');
      });

      it('allows a promoted user whose token still says user', async () => {
        const { token, email } = await registerAndLogin();
        await setRole(email, 'admin');

        const response = await adminOnly(token);

        expect(response.status).toBe(200);
        expect((response.body as WhoAmIBody).user.role).toBe('admin');
      });
    });
  });
});
