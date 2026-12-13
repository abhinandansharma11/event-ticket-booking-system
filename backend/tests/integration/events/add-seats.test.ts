import { randomInt } from 'node:crypto';
import mongoose, { Types } from 'mongoose';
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

const eventsCollection = () => mongoose.connection.collection('events');
const bookingsCollection = () => mongoose.connection.collection('bookings');
const findStored = (id: string) => eventsCollection().findOne({ _id: new Types.ObjectId(id) });
const storedSeats = async (id: string) => (await findStored(id))?.seatsAvailable as number;

interface PublicEvent extends EventInput {
  id: string;
}
interface ResponseBody {
  event: PublicEvent;
  error: { code: string; message: string; details: { field: string; message: string }[] };
}
const bodyOf = (response: Response) => response.body as ResponseBody;

describe('POST /api/events/:id/add-seats', () => {
  const app = createApp({ auth: buildAuthSettings() });
  let testDatabase: TestDatabase;
  let admin: LoggedInUser;
  let user: LoggedInUser;

  const withToken = (call: request.Test, token: string | null) =>
    token === null ? call : call.set('Authorization', `Bearer ${token}`);

  const createEvent = async (overrides: Partial<EventInput> = {}) => {
    const response = await withToken(request(app).post('/api/events'), admin.token).send(
      buildEventInput(overrides),
    );
    expect(response.status).toBe(201);
    return bodyOf(response).event;
  };

  const addSeats = (id: string, body: object, token: string | null = admin.token) =>
    withToken(request(app).post(`/api/events/${id}/add-seats`), token).send(body);

  const book = (id: string, tickets: number) =>
    withToken(request(app).post(`/api/events/${id}/book`), user.token).send({ tickets });

  const expectError = (response: Response, status: number, code: string) => {
    expect(response.status).toBe(status);
    expect(bodyOf(response).error).toMatchObject({ code, message: expect.any(String) as string });
  };

  beforeAll(async () => {
    testDatabase = await startTestDatabase();
    await connectToDatabase(testDatabase.uri);
    await mongoose.connection.syncIndexes();
    admin = await createLoggedInAdmin(app);
    user = await createLoggedInUser(app);
  }, 120_000);

  afterEach(async () => {
    await bookingsCollection().deleteMany({});
    await eventsCollection().deleteMany({});
  });

  afterAll(async () => {
    await disconnectFromDatabase();
    await testDatabase.stop();
  });

  describe('as an admin', () => {
    it.each([
      ['one seat', 1],
      ['the 50 from the assignment', 50],
      ['a random batch', randomInt(2, 10_000)],
    ])('adds %s and returns the updated event', async (_case, seats) => {
      const initial = randomInt(0, 1_000);
      const event = await createEvent({ seatsAvailable: initial });

      const response = await addSeats(event.id, { seats });

      expect(response.status).toBe(200);
      expect(bodyOf(response).event).toEqual({ ...event, seatsAvailable: initial + seats });
      expect(await storedSeats(event.id)).toBe(initial + seats);
    });

    it('changes nothing but the seats', async () => {
      const event = await createEvent({ seatsAvailable: 10 });
      const before = await findStored(event.id);

      expect((await addSeats(event.id, { seats: 5 })).status).toBe(200);

      const { seatsAvailable, updatedAt: _after, ...rest } = (await findStored(event.id))!;
      const { seatsAvailable: _seats, updatedAt: _before, ...restBefore } = before!;
      expect(seatsAvailable).toBe(15);
      expect(rest).toEqual(restBefore);
    });

    it('makes a sold-out event bookable again', async () => {
      const event = await createEvent({ seatsAvailable: 0 });
      expect((await book(event.id, 1)).status).toBe(409);

      expect((await addSeats(event.id, { seats: 3 })).status).toBe(200);

      expect((await book(event.id, 3)).status).toBe(201);
      expect(await storedSeats(event.id)).toBe(0);
    });

    it('leaves other events untouched', async () => {
      const [target, other] = [await createEvent(), await createEvent()];
      const otherBefore = await findStored(other.id);

      expect((await addSeats(target.id, { seats: 25 })).status).toBe(200);

      expect(await findStored(other.id)).toEqual(otherBefore);
    });
  });

  describe('with an invalid seat count', () => {
    it.each<[string, object]>([
      ['zero', { seats: 0 }],
      ['a negative count', { seats: -10 }],
      ['a fractional count', { seats: 2.5 }],
      ['a string', { seats: '50' }],
      ['null', { seats: null }],
      ['a count beyond the safe integer range', { seats: 2 ** 53 }],
      ['no count', {}],
    ])('returns 400 for %s, leaving the seats unchanged', async (_case, body) => {
      const event = await createEvent({ seatsAvailable: 30 });

      const response = await addSeats(event.id, body);

      expectError(response, 400, 'VALIDATION_ERROR');
      expect(bodyOf(response).error.details).toEqual([expect.objectContaining({ field: 'seats' })]);
      expect(await storedSeats(event.id)).toBe(30);
    });

    it('returns 400 for any other field, such as a new seat total', async () => {
      const event = await createEvent({ seatsAvailable: 30 });

      const response = await addSeats(event.id, { seats: 5, seatsAvailable: 1 });

      expectError(response, 400, 'VALIDATION_ERROR');
      expect(bodyOf(response).error.details).toEqual([
        expect.objectContaining({ field: 'seatsAvailable' }),
      ]);
      expect(await storedSeats(event.id)).toBe(30);
    });

    it('returns 409 when the new total would exceed the largest safe seat count', async () => {
      const event = await createEvent({ seatsAvailable: Number.MAX_SAFE_INTEGER - 2 });

      expectError(await addSeats(event.id, { seats: 3 }), 409, 'SEAT_LIMIT_EXCEEDED');
      expect(await storedSeats(event.id)).toBe(Number.MAX_SAFE_INTEGER - 2);
    });
  });

  describe('addressing the event', () => {
    it('returns 404 for an event that does not exist', async () => {
      expectError(
        await addSeats(new Types.ObjectId().toString(), { seats: 5 }),
        404,
        'EVENT_NOT_FOUND',
      );
      expect(await eventsCollection().countDocuments()).toBe(0);
    });

    it.each(['not-an-id', '123'])('returns 400 for the malformed id %p', async (id) => {
      const response = await addSeats(id, { seats: 5 });

      expectError(response, 400, 'VALIDATION_ERROR');
      expect(bodyOf(response).error.details).toEqual([expect.objectContaining({ field: 'id' })]);
    });
  });

  describe('access control', () => {
    it('returns 401 without a token, leaving the seats unchanged', async () => {
      const event = await createEvent({ seatsAvailable: 30 });

      expectError(await addSeats(event.id, { seats: 5 }, null), 401, 'AUTHENTICATION_REQUIRED');
      expect(await storedSeats(event.id)).toBe(30);
    });

    it('returns 403 for a regular user, leaving the seats unchanged', async () => {
      const event = await createEvent({ seatsAvailable: 30 });

      expectError(await addSeats(event.id, { seats: 5 }, user.token), 403, 'FORBIDDEN');
      expect(await storedSeats(event.id)).toBe(30);
    });
  });

  describe('concurrency', () => {
    it('applies every one of many simultaneous additions', async () => {
      const initial = randomInt(0, 100);
      const event = await createEvent({ seatsAvailable: initial });
      const batches = Array.from({ length: 12 }, () => randomInt(1, 50));

      const responses = await Promise.all(batches.map((seats) => addSeats(event.id, { seats })));

      expect(responses.map((response) => response.status)).toEqual(batches.map(() => 200));
      const added = batches.reduce((sum, seats) => sum + seats, 0);
      expect(await storedSeats(event.id)).toBe(initial + added);
    });

    it('keeps the seat count exact when additions and bookings race', async () => {
      const initial = randomInt(0, 5);
      const event = await createEvent({ seatsAvailable: initial });
      const additions = Array.from({ length: 6 }, () => randomInt(1, 10));
      const bookings = Array.from({ length: 10 }, () => randomInt(1, 4));

      const [addResponses, bookResponses] = await Promise.all([
        Promise.all(additions.map((seats) => addSeats(event.id, { seats }))),
        Promise.all(bookings.map((tickets) => book(event.id, tickets))),
      ]);

      expect(addResponses.map((response) => response.status)).toEqual(additions.map(() => 200));
      bookResponses
        .filter((response) => response.status !== 201)
        .forEach((response) => expectError(response, 409, 'NOT_ENOUGH_SEATS'));
      const added = additions.reduce((sum, seats) => sum + seats, 0);
      const sold = bookings
        .filter((_tickets, i) => bookResponses[i].status === 201)
        .reduce((sum, tickets) => sum + tickets, 0);
      const stored = await bookingsCollection()
        .find({ event: new Types.ObjectId(event.id) })
        .toArray();

      expect(await storedSeats(event.id)).toBe(initial + added - sold);
      expect(stored.reduce((sum, booking) => sum + (booking.tickets as number), 0)).toBe(sold);
    });
  });
});
