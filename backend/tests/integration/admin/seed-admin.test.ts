import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectToDatabase, disconnectFromDatabase } from '../../../src/db/connection';
import { seedAdmin } from '../../../src/modules/users/admin-seed';
import { buildRegistration } from '../../helpers/fixtures/users';
import { startTestDatabase, type TestDatabase } from '../../helpers/test-database';

const MIN_BCRYPT_COST = 10;
const usersCollection = () => mongoose.connection.collection('users');

describe('seedAdmin', () => {
  let testDatabase: TestDatabase;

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

  it('creates an admin account from the given details', async () => {
    const admin = buildRegistration();

    await expect(seedAdmin(admin)).resolves.toBe('created');

    const stored = await usersCollection().findOne({ email: admin.email });
    expect(stored).toMatchObject({ name: admin.name, email: admin.email, role: 'admin' });
    expect(await usersCollection().countDocuments()).toBe(1);
  });

  it('stores a salted bcrypt hash, never the password itself', async () => {
    const admin = buildRegistration();

    await seedAdmin(admin);

    const stored = await usersCollection().findOne({ email: admin.email });
    const passwordHash = stored?.passwordHash as string;
    expect(passwordHash).not.toContain(admin.password);
    expect(bcrypt.getRounds(passwordHash)).toBeGreaterThanOrEqual(MIN_BCRYPT_COST);
    await expect(bcrypt.compare(admin.password, passwordHash)).resolves.toBe(true);
    expect(stored).not.toHaveProperty('password');
  });

  describe('when run again', () => {
    it('reports that the admin already exists and keeps a single account', async () => {
      const admin = buildRegistration();
      await seedAdmin(admin);

      await expect(seedAdmin(admin)).resolves.toBe('already-exists');

      expect(await usersCollection().countDocuments({ email: admin.email })).toBe(1);
    });

    it('leaves the existing admin unchanged, even if the details differ', async () => {
      const admin = buildRegistration();
      await seedAdmin(admin);
      const before = await usersCollection().findOne({ email: admin.email });

      const outcome = await seedAdmin({ ...admin, name: 'Other Name', password: 'Other-pass-123' });

      expect(outcome).toBe('already-exists');
      expect(await usersCollection().findOne({ email: admin.email })).toEqual(before);
    });

    it('creates exactly one admin when several runs happen at the same time', async () => {
      const admin = buildRegistration();

      const outcomes = await Promise.all([seedAdmin(admin), seedAdmin(admin), seedAdmin(admin)]);

      expect(outcomes.sort()).toEqual(['already-exists', 'already-exists', 'created']);
      expect(await usersCollection().countDocuments({ email: admin.email })).toBe(1);
    });

    it('treats a differently cased email as the same account', async () => {
      const admin = buildRegistration();
      await seedAdmin(admin);

      await expect(seedAdmin({ ...admin, email: admin.email.toUpperCase() })).resolves.toBe(
        'already-exists',
      );
      expect(await usersCollection().countDocuments()).toBe(1);
    });
  });

  describe('when a regular user already has the email', () => {
    it('refuses to promote them and leaves their account untouched', async () => {
      const existing = buildRegistration();
      await usersCollection().insertOne({
        name: existing.name,
        email: existing.email,
        passwordHash: await bcrypt.hash(existing.password, 4),
        role: 'user',
      });
      const before = await usersCollection().findOne({ email: existing.email });

      await expect(seedAdmin(buildRegistration({ email: existing.email }))).rejects.toThrow(
        /already registered as a regular user/i,
      );

      expect(await usersCollection().findOne({ email: existing.email })).toEqual(before);
      expect(await usersCollection().countDocuments({ role: 'admin' })).toBe(0);
    });
  });

  it('does not change other users', async () => {
    const regular = buildRegistration();
    await usersCollection().insertOne({
      name: regular.name,
      email: regular.email,
      passwordHash: await bcrypt.hash(regular.password, 4),
      role: 'user',
    });

    await seedAdmin(buildRegistration());

    expect(await usersCollection().findOne({ email: regular.email })).toMatchObject({
      role: 'user',
    });
    expect(await usersCollection().countDocuments({ role: 'admin' })).toBe(1);
  });
});
