import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request, { type Response } from 'supertest';
import { createApp } from '../../../src/app';
import { connectToDatabase, disconnectFromDatabase } from '../../../src/db/connection';
import { buildAuthSettings } from '../../helpers/fixtures/auth-settings';
import { buildRegistration, type RegistrationDetails } from '../../helpers/fixtures/users';
import { startTestDatabase, type TestDatabase } from '../../helpers/test-database';

const REGISTER_URL = '/api/auth/register';
const BCRYPT_HASH = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
const MIN_BCRYPT_COST = 10;

/** Users are read straight from MongoDB, so the tests check what was really stored. */
const usersCollection = () => mongoose.connection.collection('users');
const findStoredUser = (email: string) => usersCollection().findOne({ email });
const countStoredUsers = () => usersCollection().countDocuments();

/** The response shapes the API promises: a public user profile, or a structured error. */
interface ResponseBody {
  user: { id: string; name: string; email: string; role: string };
  error: { code: string; message: string; details: { field: string; message: string }[] };
}
const bodyOf = (response: Response) => response.body as ResponseBody;

describe('POST /api/auth/register', () => {
  const app = createApp({ auth: buildAuthSettings() });
  let testDatabase: TestDatabase;

  const register = (body: object) => request(app).post(REGISTER_URL).send(body);

  beforeAll(async () => {
    testDatabase = await startTestDatabase();
    await connectToDatabase(testDatabase.uri);
    // Build the indexes declared by registered models before any test relies on them.
    await mongoose.connection.syncIndexes();
  }, 120_000);

  afterEach(async () => {
    await usersCollection().deleteMany({});
  });

  afterAll(async () => {
    await disconnectFromDatabase();
    await testDatabase.stop();
  });

  describe('with valid details', () => {
    it.each([
      ['a typical user', buildRegistration()],
      ['a name with accents and an apostrophe', buildRegistration({ name: "Renée D'Souza" })],
      ['a single-character name', buildRegistration({ name: 'X' })],
    ])('returns 201 with the public profile of %s', async (_case, details) => {
      const response = await register(details);

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        user: {
          id: expect.any(String) as string,
          name: details.name,
          email: details.email,
          role: 'user',
        },
      });
    });

    it('normalises the email to trimmed lowercase and trims the name', async () => {
      const details = buildRegistration();
      const response = await register({
        ...details,
        name: `  ${details.name}  `,
        email: `  ${details.email.toUpperCase()}  `,
      });

      expect(response.status).toBe(201);
      expect(bodyOf(response).user).toMatchObject({ name: details.name, email: details.email });
    });

    it('persists the user in MongoDB with the default "user" role', async () => {
      const details = buildRegistration();

      const response = await register(details);

      const stored = await findStoredUser(details.email);
      expect(stored).not.toBeNull();
      expect(stored?._id.toString()).toBe(bodyOf(response).user.id);
      expect(stored).toMatchObject({ name: details.name, email: details.email, role: 'user' });
      expect(await countStoredUsers()).toBe(1);
    });

    it('stores a salted bcrypt hash of the password, never the password itself', async () => {
      const details = buildRegistration();

      await register(details);

      const stored = await findStoredUser(details.email);
      const passwordHash = stored?.passwordHash as string;
      expect(passwordHash).toMatch(BCRYPT_HASH);
      expect(passwordHash).not.toContain(details.password);
      expect(bcrypt.getRounds(passwordHash)).toBeGreaterThanOrEqual(MIN_BCRYPT_COST);
      await expect(bcrypt.compare(details.password, passwordHash)).resolves.toBe(true);
      await expect(bcrypt.compare(`${details.password}x`, passwordHash)).resolves.toBe(false);
      expect(stored).not.toHaveProperty('password');
    });

    it('gives users with the same password different hashes', async () => {
      const password = buildRegistration().password;
      const first = buildRegistration({ password });
      const second = buildRegistration({ password });

      await register(first);
      await register(second);

      const [firstStored, secondStored] = await Promise.all([
        findStoredUser(first.email),
        findStoredUser(second.email),
      ]);
      expect(firstStored?.passwordHash).toMatch(BCRYPT_HASH);
      expect(firstStored?.passwordHash).not.toBe(secondStored?.passwordHash);
    });

    it('never returns the password or its hash', async () => {
      const details = buildRegistration();

      const response = await register(details);

      expect(response.status).toBe(201);
      const stored = await findStoredUser(details.email);
      const body = JSON.stringify(response.body);
      expect(body).not.toContain(details.password);
      expect(body).not.toContain(stored?.passwordHash as string);
      expect(body).not.toMatch(/password/i);
    });

    // bcrypt only uses the first 72 bytes of a password, so longer ones are rejected (see below).
    it.each([
      ['the shortest allowed password (8 characters)', 'a'.repeat(8)],
      ['the longest allowed password (72 bytes)', 'b'.repeat(72)],
    ])('accepts %s', async (_case, password) => {
      const response = await register(buildRegistration({ password }));

      expect(response.status).toBe(201);
    });
  });

  describe('with an email that is already registered', () => {
    it('returns 409 and keeps only the original user', async () => {
      const original = buildRegistration();
      await register(original);

      const response = await register(buildRegistration({ email: original.email }));

      expect(response.status).toBe(409);
      expect(response.body).toEqual({
        error: { code: 'EMAIL_ALREADY_REGISTERED', message: expect.any(String) as string },
      });
      expect(await countStoredUsers()).toBe(1);
      expect(await findStoredUser(original.email)).toMatchObject({ name: original.name });
    });

    it('treats differences in letter case and surrounding spaces as the same email', async () => {
      const original = buildRegistration();
      await register(original);

      const response = await register(
        buildRegistration({ email: ` ${original.email.toUpperCase()} ` }),
      );

      expect(response.status).toBe(409);
      expect(await countStoredUsers()).toBe(1);
    });

    it('lets exactly one of several simultaneous registrations succeed', async () => {
      const email = buildRegistration().email;
      const attempts = 5;

      const responses = await Promise.all(
        Array.from({ length: attempts }, () => register(buildRegistration({ email }))),
      );

      const statuses = responses.map((response) => response.status).sort();
      expect(statuses).toEqual([201, ...Array<number>(attempts - 1).fill(409)]);
      expect(await countStoredUsers()).toBe(1);
    });

    it('is enforced by a unique index in MongoDB, not only by application checks', async () => {
      const email = buildRegistration().email;
      await usersCollection().insertOne({ email });

      await expect(usersCollection().insertOne({ email })).rejects.toMatchObject({
        code: 11000,
      });
    });
  });

  describe('with missing or invalid details', () => {
    const valid = buildRegistration();
    const without = (field: keyof RegistrationDetails) => {
      const { [field]: _omitted, ...rest } = buildRegistration();
      return rest;
    };

    it.each<[string, object, string]>([
      ['the name is missing', without('name'), 'name'],
      ['the name is blank', { ...valid, name: '   ' }, 'name'],
      ['the name is not a string', { ...valid, name: 42 }, 'name'],
      ['the email is missing', without('email'), 'email'],
      ['the email has no @', { ...valid, email: 'not-an-email' }, 'email'],
      ['the email has no domain', { ...valid, email: 'someone@' }, 'email'],
      ['the email has no local part', { ...valid, email: '@example.test' }, 'email'],
      ['the email contains a space', { ...valid, email: 'some one@example.test' }, 'email'],
      ['the email is not a string', { ...valid, email: ['a@example.test'] }, 'email'],
      ['the password is missing', without('password'), 'password'],
      ['the password is 7 characters', { ...valid, password: 'c'.repeat(7) }, 'password'],
      ['the password is longer than 72 bytes', { ...valid, password: 'd'.repeat(73) }, 'password'],
      // 'é' takes 2 bytes in UTF-8: 37 of them are 74 bytes although only 37 characters.
      [
        'the password is over 72 bytes in UTF-8',
        { ...valid, password: 'é'.repeat(37) },
        'password',
      ],
      ['the password is not a string', { ...valid, password: 12345678 }, 'password'],
    ])('returns 400 when %s', async (_case, body, field) => {
      const response = await register(body);

      expect(response.status).toBe(400);
      expect(bodyOf(response).error).toMatchObject({ code: 'VALIDATION_ERROR' });
      expect(bodyOf(response).error.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field })]),
      );
      expect(await countStoredUsers()).toBe(0);
    });

    it('reports every invalid field at once', async () => {
      const response = await register({ name: '', email: 'nope', password: 'short' });

      expect(response.status).toBe(400);
      const fields = bodyOf(response).error.details.map((d) => d.field);
      expect(fields).toEqual(expect.arrayContaining(['name', 'email', 'password']));
    });

    it('returns 400 for an empty body', async () => {
      const response = await register({});

      expect(response.status).toBe(400);
      expect(bodyOf(response).error).toMatchObject({ code: 'VALIDATION_ERROR' });
      expect(await countStoredUsers()).toBe(0);
    });
  });

  describe('role assignment', () => {
    it.each(['admin', 'user', 'superuser'])(
      'rejects a request that tries to choose the role "%s"',
      async (role) => {
        const response = await register({ ...buildRegistration(), role });

        expect(response.status).toBe(400);
        expect(bodyOf(response).error.details).toEqual(
          expect.arrayContaining([expect.objectContaining({ field: 'role' })]),
        );
        expect(await countStoredUsers()).toBe(0);
      },
    );

    it('never creates an admin through registration', async () => {
      await register({ ...buildRegistration(), role: 'admin' });
      const accepted = await register(buildRegistration());

      expect(accepted.status).toBe(201);
      expect(await usersCollection().countDocuments({ role: 'user' })).toBe(1);
      expect(await usersCollection().countDocuments({ role: 'admin' })).toBe(0);
    });
  });

  describe('with a malformed JSON body', () => {
    /** Valid details serialised as JSON, then broken in a specific way. */
    const malformed: [string, (json: string) => string][] = [
      ['is cut off before the end', (json) => json.slice(0, -1)],
      ['has a trailing comma', (json) => json.replace(/}$/, ',}')],
      ['uses single quotes', (json) => json.replaceAll('"', "'")],
      ['has an unquoted key', (json) => json.replace('"name"', 'name')],
    ];

    it.each(malformed)(
      'returns 400 without revealing parser details when the body %s',
      async (_case, breakJson) => {
        const details = buildRegistration();
        const rawBody = breakJson(JSON.stringify(details));

        const response = await request(app)
          .post(REGISTER_URL)
          .set('Content-Type', 'application/json')
          .send(rawBody);

        expect(response.status).toBe(400);
        expect(response.headers['content-type']).toMatch(/application\/json/);
        expect(response.body).toEqual({
          error: { code: 'INVALID_JSON', message: expect.any(String) as string },
        });

        // Neither the submitted data nor the JSON parser's internals may be echoed back.
        const text = response.text;
        expect(text).not.toContain(details.password);
        expect(text).not.toContain(details.email);
        expect(text).not.toMatch(/SyntaxError|Unexpected token|JSON\.parse|position \d+|\n\s+at /);
        expect(await countStoredUsers()).toBe(0);
      },
    );
  });
});
