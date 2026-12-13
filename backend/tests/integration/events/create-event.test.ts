import mongoose from 'mongoose';
import request, { type Response } from 'supertest';
import { createApp } from '../../../src/app';
import { connectToDatabase, disconnectFromDatabase } from '../../../src/db/connection';
import {
  createLoggedInAdmin,
  createLoggedInUser,
  type LoggedInUser,
} from '../../helpers/authenticated-users';
import { buildAuthSettings } from '../../helpers/fixtures/auth-settings';
import { buildEventInput, type EventInput } from '../../helpers/fixtures/events';
import { startTestDatabase, type TestDatabase } from '../../helpers/test-database';

const EVENTS_URL = '/api/events';

const eventsCollection = () => mongoose.connection.collection('events');
const countStoredEvents = () => eventsCollection().countDocuments();

interface ResponseBody {
  event: EventInput & { id: string };
  error: { code: string; message: string; details: { field: string; message: string }[] };
}
const bodyOf = (response: Response) => response.body as ResponseBody;

describe('POST /api/events', () => {
  const app = createApp({ auth: buildAuthSettings() });
  let testDatabase: TestDatabase;
  let admin: LoggedInUser;

  /** Sends as the admin by default; pass `null` to send no Authorization header at all. */
  const createEvent = (body: object, token: string | null = admin.token) => {
    const call = request(app).post(EVENTS_URL);
    return (token === null ? call : call.set('Authorization', `Bearer ${token}`)).send(body);
  };

  const expectError = (response: Response, status: number, code: string) => {
    expect(response.status).toBe(status);
    expect(bodyOf(response).error).toMatchObject({ code, message: expect.any(String) as string });
  };

  beforeAll(async () => {
    testDatabase = await startTestDatabase();
    await connectToDatabase(testDatabase.uri);
    await mongoose.connection.syncIndexes();
    admin = await createLoggedInAdmin(app);
  }, 120_000);

  afterEach(async () => {
    await eventsCollection().deleteMany({});
  });

  afterAll(async () => {
    await disconnectFromDatabase();
    await testDatabase.stop();
  });

  describe('as an administrator', () => {
    it.each([
      ['a concert', buildEventInput({ category: 'concert' })],
      ['a free conference', buildEventInput({ category: 'conference', ticketPrice: 0 })],
      ['a sports event with one seat', buildEventInput({ category: 'sports', seatsAvailable: 1 })],
      ['a category outside the examples', buildEventInput({ category: 'stand-up comedy' })],
    ])('creates %s and returns 201 with the event', async (_case, input) => {
      const response = await createEvent(input);

      expect(response.status).toBe(201);
      expect(bodyOf(response).event).toEqual({ ...input, id: expect.any(String) as string });
    });

    it('stores every required field in MongoDB', async () => {
      const input = buildEventInput({ ticketPrice: 1499.5, seatsAvailable: 320 });

      const response = await createEvent(input);

      expect(response.status).toBe(201);
      const stored = await eventsCollection().findOne({ code: input.code });
      expect(stored?._id.toString()).toBe(bodyOf(response).event.id);
      expect(stored).toMatchObject({
        code: input.code,
        name: input.name,
        venue: input.venue,
        category: input.category,
        dateTime: new Date(input.dateTime),
        ticketPriceInMinorUnits: 149_950,
        seatsAvailable: 320,
      });
      expect(await countStoredEvents()).toBe(1);
    });

    it('normalises the event code to trimmed upper case and trims text fields', async () => {
      const input = buildEventInput({ code: 'rock-night-01' });

      const response = await createEvent({
        ...input,
        code: '  rock-night-01  ',
        name: `  ${input.name}  `,
        venue: `  ${input.venue}  `,
        category: `  ${input.category}  `,
      });

      expect(response.status).toBe(201);
      expect(bodyOf(response).event).toMatchObject({
        code: 'ROCK-NIGHT-01',
        name: input.name,
        venue: input.venue,
        category: input.category,
      });
    });

    it('stores the exact moment given with a time-zone offset, in UTC', async () => {
      const input = buildEventInput({ dateTime: '2031-03-14T19:30:00+05:30' });

      const response = await createEvent(input);

      expect(response.status).toBe(201);
      expect(bodyOf(response).event.dateTime).toBe('2031-03-14T14:00:00.000Z');
      const stored = await eventsCollection().findOne({ code: input.code });
      expect((stored?.dateTime as Date).toISOString()).toBe('2031-03-14T14:00:00.000Z');
    });

    // Prices are kept as whole minor units (e.g. cents) so that later totals, such as
    // ticket price x tickets, are exact. 0.29 * 100 is 28.999999999999996 in floating point.
    it.each([
      [0, 0],
      [0.29, 29],
      [19.99, 1_999],
      [250, 25_000],
      [1099.1, 109_910],
    ])(
      'stores a ticket price of %d as %d minor units without rounding errors',
      async (price, minor) => {
        const input = buildEventInput({ ticketPrice: price });

        const response = await createEvent(input);

        expect(response.status).toBe(201);
        expect(bodyOf(response).event.ticketPrice).toBe(price);
        const stored = await eventsCollection().findOne({ code: input.code });
        expect(stored?.ticketPriceInMinorUnits).toBe(minor);
        expect(Number.isInteger(stored?.ticketPriceInMinorUnits)).toBe(true);
      },
    );

    it('accepts zero available seats for a sold-out event', async () => {
      const input = buildEventInput({ seatsAvailable: 0 });

      const response = await createEvent(input);

      expect(response.status).toBe(201);
      expect(bodyOf(response).event.seatsAvailable).toBe(0);
    });
  });

  describe('access control', () => {
    it('returns 401 without a token and stores nothing', async () => {
      expectError(await createEvent(buildEventInput(), null), 401, 'AUTHENTICATION_REQUIRED');
      expect(await countStoredEvents()).toBe(0);
    });

    it('returns 401 for an invalid token and stores nothing', async () => {
      expectError(await createEvent(buildEventInput(), 'not-a-token'), 401, 'INVALID_TOKEN');
      expect(await countStoredEvents()).toBe(0);
    });

    it('returns 403 for a regular user and stores nothing', async () => {
      const user = await createLoggedInUser(app);

      expectError(await createEvent(buildEventInput(), user.token), 403, 'FORBIDDEN');
      expect(await countStoredEvents()).toBe(0);
    });
  });

  describe('with an event code that is already used', () => {
    it('returns 409 and keeps the original event unchanged', async () => {
      const original = buildEventInput();
      await createEvent(original);
      const before = await eventsCollection().findOne({ code: original.code });

      const response = await createEvent(buildEventInput({ code: original.code }));

      expectError(response, 409, 'EVENT_CODE_ALREADY_EXISTS');
      expect(await countStoredEvents()).toBe(1);
      expect(await eventsCollection().findOne({ code: original.code })).toEqual(before);
    });

    it('treats differences in letter case and surrounding spaces as the same code', async () => {
      await createEvent(buildEventInput({ code: 'JAZZ-2031' }));

      const response = await createEvent(buildEventInput({ code: ' jazz-2031 ' }));

      expectError(response, 409, 'EVENT_CODE_ALREADY_EXISTS');
      expect(await countStoredEvents()).toBe(1);
    });

    it('lets exactly one of several simultaneous requests succeed', async () => {
      const code = buildEventInput().code;
      const attempts = 5;

      const responses = await Promise.all(
        Array.from({ length: attempts }, () => createEvent(buildEventInput({ code }))),
      );

      const statuses = responses.map((response) => response.status).sort();
      expect(statuses).toEqual([201, ...Array<number>(attempts - 1).fill(409)]);
      expect(await countStoredEvents()).toBe(1);
    });

    it('is enforced by a unique index in MongoDB, not only by application checks', async () => {
      const code = buildEventInput().code;
      await eventsCollection().insertOne({ code });

      await expect(eventsCollection().insertOne({ code })).rejects.toMatchObject({ code: 11000 });
    });
  });

  describe('with missing or invalid details', () => {
    const fields: (keyof EventInput)[] = [
      'code',
      'name',
      'venue',
      'category',
      'dateTime',
      'ticketPrice',
      'seatsAvailable',
    ];

    it.each(fields)('returns 400 when %s is missing', async (field) => {
      const { [field]: _omitted, ...input } = buildEventInput();

      const response = await createEvent(input);

      expectError(response, 400, 'VALIDATION_ERROR');
      expect(bodyOf(response).error.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field })]),
      );
      expect(await countStoredEvents()).toBe(0);
    });

    it.each<[string, Partial<Record<keyof EventInput, unknown>>, string]>([
      ['the code is blank', { code: '   ' }, 'code'],
      ['the name is blank', { name: '' }, 'name'],
      ['the venue is blank', { venue: '  ' }, 'venue'],
      ['the category is blank', { category: '' }, 'category'],
      ['the name is not a string', { name: 42 }, 'name'],
      ['the date is not a date', { dateTime: 'next friday' }, 'dateTime'],
      ['the month does not exist', { dateTime: '2031-13-01T10:00:00Z' }, 'dateTime'],
      ['the day does not exist', { dateTime: '2031-02-30T10:00:00Z' }, 'dateTime'],
      ['the time is missing', { dateTime: '2031-03-01' }, 'dateTime'],
      ['the time zone is missing', { dateTime: '2031-03-01T19:30:00' }, 'dateTime'],
      ['the date is a number', { dateTime: 1_930_000_000_000 }, 'dateTime'],
      ['the price is negative', { ticketPrice: -1 }, 'ticketPrice'],
      ['the price is one cent below zero', { ticketPrice: -0.01 }, 'ticketPrice'],
      ['the price has more than two decimals', { ticketPrice: 10.005 }, 'ticketPrice'],
      ['the price is a string', { ticketPrice: '10' }, 'ticketPrice'],
      ['the price is null', { ticketPrice: null }, 'ticketPrice'],
      ['the seat count is negative', { seatsAvailable: -1 }, 'seatsAvailable'],
      ['the seat count is fractional', { seatsAvailable: 2.5 }, 'seatsAvailable'],
      ['the seat count is a string', { seatsAvailable: '100' }, 'seatsAvailable'],
      ['an id is supplied', { id: '64b7f0000000000000000000' } as object, 'id'],
    ])('returns 400 when %s', async (_case, overrides, field) => {
      const response = await createEvent({ ...buildEventInput(), ...overrides });

      expectError(response, 400, 'VALIDATION_ERROR');
      expect(bodyOf(response).error.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field })]),
      );
      expect(await countStoredEvents()).toBe(0);
    });

    it('reports every invalid field at once', async () => {
      const response = await createEvent({
        ...buildEventInput(),
        name: '',
        ticketPrice: -5,
        seatsAvailable: 1.5,
      });

      expectError(response, 400, 'VALIDATION_ERROR');
      const reported = bodyOf(response).error.details.map((detail) => detail.field);
      expect(reported).toEqual(expect.arrayContaining(['name', 'ticketPrice', 'seatsAvailable']));
    });

    it('returns 400 for an empty body', async () => {
      expectError(await createEvent({}), 400, 'VALIDATION_ERROR');
      expect(await countStoredEvents()).toBe(0);
    });
  });
});
