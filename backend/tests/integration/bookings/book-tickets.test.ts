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

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const fromNow = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

const eventsCollection = () => mongoose.connection.collection('events');
const bookingsCollection = () => mongoose.connection.collection('bookings');
const storedSeats = async (eventId: string) =>
  (await eventsCollection().findOne({ _id: new Types.ObjectId(eventId) }))?.seatsAvailable as
    number | undefined;
const bookingsFor = (eventId: string) =>
  bookingsCollection()
    .find({ event: new Types.ObjectId(eventId) })
    .toArray();

interface PublicEvent extends EventInput {
  id: string;
}
interface PublicBooking {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  totalPrice: number;
  status: string;
  bookedAt: string;
}
interface ResponseBody {
  event: PublicEvent;
  events: PublicEvent[];
  booking: PublicBooking;
  error: { code: string; message: string; details: { field: string; message: string }[] };
}
const bodyOf = (response: Response) => response.body as ResponseBody;

/**
 * Makes MongoDB itself reject writes to a collection, through a collection validator. This
 * fails a real write inside the booking transaction without mocking any application code.
 */
async function rejectWritesTo(collection: string, validator: object) {
  const db = mongoose.connection.db!;
  const exists = (await db.listCollections({ name: collection }).toArray()).length > 0;
  if (exists) await db.command({ collMod: collection, validator, validationLevel: 'strict' });
  else await db.createCollection(collection, { validator, validationLevel: 'strict' });
}
const acceptWritesTo = (collection: string) =>
  mongoose.connection.db!.command({ collMod: collection, validator: {} });

describe('POST /api/events/:id/book', () => {
  const app = createApp({ auth: buildAuthSettings() });
  let testDatabase: TestDatabase;
  let admin: LoggedInUser;
  let customer: LoggedInUser;
  let otherCustomers: LoggedInUser[];

  const withToken = (call: request.Test, token: string | null) =>
    token === null ? call : call.set('Authorization', `Bearer ${token}`);

  /** Creates an event through the real admin endpoint and returns it as the API does. */
  const createEvent = async (overrides: Partial<EventInput> = {}) => {
    const response = await withToken(request(app).post('/api/events'), admin.token).send(
      buildEventInput(overrides),
    );
    expect(response.status).toBe(201);
    return bodyOf(response).event;
  };

  const book = (eventId: string, body: object, token: string | null = customer.token) =>
    withToken(request(app).post(`/api/events/${eventId}/book`), token).send(body);

  const expectError = (response: Response, status: number, code: string) => {
    expect(response.status).toBe(status);
    expect(bodyOf(response).error).toMatchObject({ code, message: expect.any(String) as string });
  };

  /** Asserts that a rejected request left the event's seats and its bookings untouched. */
  const expectNothingBooked = async (eventId: string, seatsBefore: number) => {
    expect(await storedSeats(eventId)).toBe(seatsBefore);
    expect(await bookingsFor(eventId)).toEqual([]);
  };

  beforeAll(async () => {
    testDatabase = await startTestDatabase();
    await connectToDatabase(testDatabase.uri);
    await mongoose.connection.syncIndexes();
    admin = await createLoggedInAdmin(app);
    customer = await createLoggedInUser(app);
    otherCustomers = [await createLoggedInUser(app), await createLoggedInUser(app)];
  }, 120_000);

  afterEach(async () => {
    await bookingsCollection().deleteMany({});
    await eventsCollection().deleteMany({});
  });

  afterAll(async () => {
    await disconnectFromDatabase();
    await testDatabase.stop();
  });

  describe('a successful booking', () => {
    it('returns 201 with a confirmed booking for the logged-in user', async () => {
      const event = await createEvent({ ticketPrice: 25.5, seatsAvailable: 40 });
      const startedAt = Date.now();

      const response = await book(event.id, { tickets: 2 });

      expect(response.status).toBe(201);
      const { booking } = bodyOf(response);
      expect(booking).toEqual({
        id: expect.any(String) as string,
        userId: customer.id,
        eventId: event.id,
        tickets: 2,
        totalPrice: 51,
        status: 'confirmed',
        bookedAt: expect.any(String) as string,
      });
      expect(Date.parse(booking.bookedAt)).toBeGreaterThanOrEqual(startedAt);
      expect(Date.parse(booking.bookedAt)).toBeLessThanOrEqual(Date.now());
    });

    it.each([1, 2, 7])('reduces the seats by the %i ticket(s) booked', async (tickets) => {
      const seats = randomInt(tickets, 500);
      const event = await createEvent({ seatsAvailable: seats });

      const response = await book(event.id, { tickets });

      expect(response.status).toBe(201);
      expect(await storedSeats(event.id)).toBe(seats - tickets);
    });

    it('stores the booking in MongoDB with the user, event, tickets, total, time and status', async () => {
      const event = await createEvent({ ticketPrice: 12.75, seatsAvailable: 10 });

      const response = await book(event.id, { tickets: 4 });

      expect(response.status).toBe(201);
      const stored = await bookingsFor(event.id);
      expect(stored).toHaveLength(1);
      expect(stored[0]).toMatchObject({
        _id: new Types.ObjectId(bodyOf(response).booking.id),
        user: new Types.ObjectId(customer.id),
        event: new Types.ObjectId(event.id),
        tickets: 4,
        totalPriceInMinorUnits: 5100,
        status: 'confirmed',
        bookedAt: new Date(bodyOf(response).booking.bookedAt),
      });
    });

    it.each<[number, number, number]>([
      // [ticket price, tickets, exact total]: decimals that floating point gets wrong.
      [0.1, 3, 0.3],
      [19.99, 7, 139.93],
      [4999.99, 1, 4999.99],
      [0, 5, 0],
    ])('charges %p x %i tickets as exactly %p', async (ticketPrice, tickets, total) => {
      const event = await createEvent({ ticketPrice, seatsAvailable: tickets });

      const response = await book(event.id, { tickets });

      expect(response.status).toBe(201);
      expect(bodyOf(response).booking.totalPrice).toBe(total);
      expect((await bookingsFor(event.id))[0]).toMatchObject({
        totalPriceInMinorUnits: Math.round(total * 100),
      });
    });

    it('charges the price at booking time and keeps it when the price changes later', async () => {
      const event = await createEvent({ ticketPrice: 10, seatsAvailable: 20 });
      const repriced = await withToken(
        request(app).put(`/api/events/${event.id}`),
        admin.token,
      ).send({ ticketPrice: 15.25 });
      expect(repriced.status).toBe(200);

      const response = await book(event.id, { tickets: 2 });
      await withToken(request(app).put(`/api/events/${event.id}`), admin.token).send({
        ticketPrice: 99,
      });

      expect(response.status).toBe(201);
      expect(bodyOf(response).booking.totalPrice).toBe(30.5);
      expect((await bookingsFor(event.id))[0]).toMatchObject({ totalPriceInMinorUnits: 3050 });
    });

    it('allows booking every remaining seat, leaving the event sold out', async () => {
      const seats = randomInt(1, 50);
      const event = await createEvent({ seatsAvailable: seats });

      const response = await book(event.id, { tickets: seats });

      expect(response.status).toBe(201);
      expect(await storedSeats(event.id)).toBe(0);
    });

    it('shows the reduced seats in the event listing', async () => {
      const event = await createEvent({ seatsAvailable: 30 });
      await book(event.id, { tickets: 3 });

      const listed = await withToken(request(app).get('/api/events'), customer.token);

      expect(bodyOf(listed).events).toEqual([
        expect.objectContaining({ id: event.id, seatsAvailable: 27 }),
      ]);
    });

    it('lets a user book the same event more than once, as separate bookings', async () => {
      const event = await createEvent({ seatsAvailable: 10 });

      const responses = [
        await book(event.id, { tickets: 1 }),
        await book(event.id, { tickets: 2 }),
      ];

      expect(responses.map((response) => response.status)).toEqual([201, 201]);
      expect(await bookingsFor(event.id)).toHaveLength(2);
      expect(await storedSeats(event.id)).toBe(7);
    });
  });

  describe('a rejected booking changes no seats and creates no booking', () => {
    it.each<[string, object]>([
      ['zero tickets', { tickets: 0 }],
      ['a negative ticket count', { tickets: -2 }],
      ['a fractional ticket count', { tickets: 1.5 }],
      ['the ticket count as a string', { tickets: '2' }],
      ['a null ticket count', { tickets: null }],
      ['a boolean ticket count', { tickets: true }],
      ['the ticket count in an array', { tickets: [2] }],
      ['a ticket count beyond the safe integer range', { tickets: 2 ** 53 }],
      ['no ticket count', {}],
    ])('returns 400 for %s', async (_case, body) => {
      const event = await createEvent({ seatsAvailable: 10 });

      const response = await book(event.id, body);

      expectError(response, 400, 'VALIDATION_ERROR');
      expect(bodyOf(response).error.details).toEqual([
        expect.objectContaining({ field: 'tickets' }),
      ]);
      await expectNothingBooked(event.id, 10);
    });

    it.each(['userId', 'totalPrice', 'status'])(
      'returns 400 when the body tries to set %s',
      async (field) => {
        const event = await createEvent({ seatsAvailable: 10 });

        const response = await book(event.id, { tickets: 1, [field]: otherCustomers[0].id });

        expectError(response, 400, 'VALIDATION_ERROR');
        expect(bodyOf(response).error.details).toEqual([expect.objectContaining({ field })]);
        await expectNothingBooked(event.id, 10);
      },
    );

    it('returns 409 when more tickets are requested than seats remain', async () => {
      const seats = randomInt(1, 20);
      const event = await createEvent({ seatsAvailable: seats });

      expectError(await book(event.id, { tickets: seats + 1 }), 409, 'NOT_ENOUGH_SEATS');
      await expectNothingBooked(event.id, seats);
    });

    it('returns 409 for a sold-out event', async () => {
      const event = await createEvent({ seatsAvailable: 0 });

      expectError(await book(event.id, { tickets: 1 }), 409, 'NOT_ENOUGH_SEATS');
      await expectNothingBooked(event.id, 0);
    });

    it.each([
      ['started a minute ago', -MINUTE],
      ['ended last month', -30 * DAY],
    ])('returns 409 for an event that %s', async (_case, offset) => {
      const event = await createEvent({ dateTime: fromNow(offset), seatsAvailable: 50 });

      expectError(await book(event.id, { tickets: 1 }), 409, 'EVENT_ALREADY_STARTED');
      await expectNothingBooked(event.id, 50);
    });

    it('returns 404 for an event that does not exist', async () => {
      const response = await book(new Types.ObjectId().toString(), { tickets: 1 });

      expectError(response, 404, 'EVENT_NOT_FOUND');
      expect(await bookingsCollection().countDocuments()).toBe(0);
    });

    it.each(['not-an-id', '123', 'zzzzzzzzzzzzzzzzzzzzzzzz'])(
      'returns 400 for the malformed event id %p',
      async (id) => {
        const response = await book(id, { tickets: 1 });

        expectError(response, 400, 'VALIDATION_ERROR');
        expect(bodyOf(response).error.details).toEqual([expect.objectContaining({ field: 'id' })]);
      },
    );
  });

  describe('access control', () => {
    it('returns 401 without a token and books nothing', async () => {
      const event = await createEvent({ seatsAvailable: 5 });

      expectError(await book(event.id, { tickets: 1 }, null), 401, 'AUTHENTICATION_REQUIRED');
      await expectNothingBooked(event.id, 5);
    });

    it('returns 401 for an invalid token and books nothing', async () => {
      const event = await createEvent({ seatsAvailable: 5 });

      expectError(await book(event.id, { tickets: 1 }, 'not.a.jwt'), 401, 'INVALID_TOKEN');
      await expectNothingBooked(event.id, 5);
    });

    it('records the booking for the user in the token, whoever else exists', async () => {
      const event = await createEvent({ seatsAvailable: 5 });

      const response = await book(event.id, { tickets: 1 }, otherCustomers[1].token);

      expect(response.status).toBe(201);
      expect(bodyOf(response).booking.userId).toBe(otherCustomers[1].id);
    });
  });

  describe('concurrency', () => {
    it('never sells more seats than exist when one-ticket requests race', async () => {
      const seats = randomInt(3, 8);
      const attempts = seats + randomInt(5, 10);
      const event = await createEvent({ seatsAvailable: seats });
      const buyers = [customer, ...otherCustomers];

      const responses = await Promise.all(
        Array.from({ length: attempts }, (_, i) =>
          book(event.id, { tickets: 1 }, buyers[i % buyers.length].token),
        ),
      );

      const statuses = responses.map((response) => response.status).sort();
      expect(statuses).toEqual([
        ...Array<number>(seats).fill(201),
        ...Array<number>(attempts - seats).fill(409),
      ]);
      expect(await storedSeats(event.id)).toBe(0);
      expect(await bookingsFor(event.id)).toHaveLength(seats);
    });

    it('keeps seats and bookings consistent when requests of different sizes race', async () => {
      const seats = randomInt(10, 25);
      const event = await createEvent({ seatsAvailable: seats });
      const requested = Array.from({ length: 15 }, () => randomInt(1, 5));

      const responses = await Promise.all(requested.map((tickets) => book(event.id, { tickets })));

      // Losing requests fail cleanly as "not enough seats", never as a server error.
      responses
        .filter((response) => response.status !== 201)
        .forEach((response) => expectError(response, 409, 'NOT_ENOUGH_SEATS'));
      const sold = requested
        .filter((_tickets, i) => responses[i].status === 201)
        .reduce((sum, tickets) => sum + tickets, 0);
      const stored = await bookingsFor(event.id);

      expect(sold).toBeLessThanOrEqual(seats);
      expect(await storedSeats(event.id)).toBe(seats - sold);
      expect(stored.reduce((sum, booking) => sum + (booking.tickets as number), 0)).toBe(sold);
      // Seats only go down here, so a refusal is genuine only if it asked for more than is left.
      const left = seats - sold;
      requested
        .filter((_tickets, i) => responses[i].status === 409)
        .forEach((tickets) => expect(tickets).toBeGreaterThan(left));
    });
  });

  describe('transactions', () => {
    let consoleError: jest.SpyInstance;

    beforeEach(() => {
      // The forced database failures below are logged as unexpected errors; keep output quiet.
      consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(async () => {
      consoleError.mockRestore();
      await acceptWritesTo('bookings');
      await acceptWritesTo('events');
    });

    it('restores the seats when the booking record cannot be saved', async () => {
      const event = await createEvent({ seatsAvailable: 12 });
      await rejectWritesTo('bookings', { $expr: { $eq: [1, 0] } });

      expectError(await book(event.id, { tickets: 3 }), 500, 'INTERNAL_ERROR');

      await expectNothingBooked(event.id, 12);
    });

    it('discards the booking record when the seats cannot be updated', async () => {
      const event = await createEvent({ seatsAvailable: 12 });
      // Any write that changes this event's seats now fails inside MongoDB.
      await rejectWritesTo('events', { seatsAvailable: 12 });

      expectError(await book(event.id, { tickets: 3 }), 500, 'INTERNAL_ERROR');

      await expectNothingBooked(event.id, 12);
    });
  });

  describe('with event deletion', () => {
    const deleteEvent = (eventId: string) =>
      withToken(request(app).delete(`/api/events/${eventId}`), admin.token);

    it('refuses to delete an event that has confirmed bookings, keeping both', async () => {
      const event = await createEvent({ seatsAvailable: 8 });
      expect((await book(event.id, { tickets: 2 })).status).toBe(201);

      expectError(await deleteEvent(event.id), 409, 'EVENT_HAS_BOOKINGS');

      expect(await storedSeats(event.id)).toBe(6);
      expect(await bookingsFor(event.id)).toHaveLength(1);
    });

    it('never leaves a booking for a deleted event when deletion and booking race', async () => {
      for (let round = 0; round < 5; round += 1) {
        const event = await createEvent({ seatsAvailable: 5 });

        const [booked, deleted] = await Promise.all([
          book(event.id, { tickets: 1 }),
          deleteEvent(event.id),
        ]);

        if (deleted.status === 204) {
          expectError(booked, 404, 'EVENT_NOT_FOUND');
          expect(await bookingsFor(event.id)).toEqual([]);
        } else {
          expect(booked.status).toBe(201);
          expectError(deleted, 409, 'EVENT_HAS_BOOKINGS');
          expect(await storedSeats(event.id)).toBe(4);
        }
      }
    });
  });
});
