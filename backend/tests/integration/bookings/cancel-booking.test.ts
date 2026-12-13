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
import { acceptWritesTo, rejectWritesTo } from '../../helpers/database-faults';
import { buildAuthSettings } from '../../helpers/fixtures/auth-settings';
import { buildEventInput, type EventInput } from '../../helpers/fixtures/events';
import { startTestDatabase, type TestDatabase } from '../../helpers/test-database';

const eventsCollection = () => mongoose.connection.collection('events');
const bookingsCollection = () => mongoose.connection.collection('bookings');
const storedSeats = async (eventId: string) =>
  (await eventsCollection().findOne({ _id: new Types.ObjectId(eventId) }))
    ?.seatsAvailable as number;
const findBooking = (id: string) => bookingsCollection().findOne({ _id: new Types.ObjectId(id) });
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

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
  cancelledAt?: string;
}
interface ResponseBody {
  event: PublicEvent;
  booking: PublicBooking;
  error: { code: string; message: string; details: { field: string; message: string }[] };
}
const bodyOf = (response: Response) => response.body as ResponseBody;

describe('POST /api/bookings/:id/cancel', () => {
  const app = createApp({ auth: buildAuthSettings() });
  let testDatabase: TestDatabase;
  let admin: LoggedInUser;
  let owner: LoggedInUser;
  let stranger: LoggedInUser;

  const withToken = (call: request.Test, token: string | null) =>
    token === null ? call : call.set('Authorization', `Bearer ${token}`);

  const createEvent = async (overrides: Partial<EventInput> = {}) => {
    const response = await withToken(request(app).post('/api/events'), admin.token).send(
      buildEventInput(overrides),
    );
    expect(response.status).toBe(201);
    return bodyOf(response).event;
  };

  const updateEvent = (id: string, changes: Partial<EventInput>) =>
    withToken(request(app).put(`/api/events/${id}`), admin.token).send(changes);

  const bookRequest = (who: LoggedInUser, eventId: string, tickets: number) =>
    withToken(request(app).post(`/api/events/${eventId}/book`), who.token).send({ tickets });

  const book = async (who: LoggedInUser, eventId: string, tickets: number) => {
    const response = await bookRequest(who, eventId, tickets);
    expect(response.status).toBe(201);
    return bodyOf(response).booking;
  };

  const cancel = (bookingId: string, token: string | null = owner.token) =>
    withToken(request(app).post(`/api/bookings/${bookingId}/cancel`), token);

  const addSeats = (eventId: string, seats: number) =>
    withToken(request(app).post(`/api/events/${eventId}/add-seats`), admin.token).send({ seats });

  const expectError = (response: Response, status: number, code: string) => {
    expect(response.status).toBe(status);
    expect(bodyOf(response).error).toMatchObject({ code, message: expect.any(String) as string });
  };

  /** An event with one booking by the owner; returns both and the seats left after it. */
  const bookedEvent = async (tickets = randomInt(1, 6), overrides: Partial<EventInput> = {}) => {
    const seats = tickets + randomInt(0, 40);
    const event = await createEvent({ seatsAvailable: seats, ...overrides });
    const booking = await book(owner, event.id, tickets);
    return { event, booking, seatsLeft: seats - tickets };
  };

  /** Moves an event's start into the past, the only way a booked event can have started. */
  const startEvent = async (eventId: string) => {
    const started = await updateEvent(eventId, {
      dateTime: new Date(Date.now() - 60_000).toISOString(),
    });
    expect(started.status).toBe(200);
  };

  /** Asserts that a rejected cancellation changed neither the booking nor the seats. */
  const expectUnchanged = async (
    bookingId: string,
    bookingBefore: unknown,
    eventId: string,
    seats: number,
  ) => {
    expect(await findBooking(bookingId)).toEqual(bookingBefore);
    expect(await storedSeats(eventId)).toBe(seats);
  };

  beforeAll(async () => {
    testDatabase = await startTestDatabase();
    await connectToDatabase(testDatabase.uri);
    await mongoose.connection.syncIndexes();
    admin = await createLoggedInAdmin(app);
    owner = await createLoggedInUser(app);
    stranger = await createLoggedInUser(app);
  }, 120_000);

  afterEach(async () => {
    await bookingsCollection().deleteMany({});
    await eventsCollection().deleteMany({});
  });

  afterAll(async () => {
    await disconnectFromDatabase();
    await testDatabase.stop();
  });

  describe('a successful cancellation', () => {
    it('returns 200 with the booking marked as cancelled', async () => {
      const { booking } = await bookedEvent(3);
      const startedAt = Date.now();

      const response = await cancel(booking.id);

      expect(response.status).toBe(200);
      const cancelled = bodyOf(response).booking;
      expect(cancelled).toEqual({
        ...booking,
        status: 'cancelled',
        cancelledAt: expect.any(String) as string,
      });
      expect(Date.parse(cancelled.cancelledAt!)).toBeGreaterThanOrEqual(startedAt);
      expect(Date.parse(cancelled.cancelledAt!)).toBeLessThanOrEqual(Date.now());
    });

    it.each([1, 2, 5])('returns the %i ticket(s) to the available seats', async (tickets) => {
      const { event, booking, seatsLeft } = await bookedEvent(tickets);

      expect((await cancel(booking.id)).status).toBe(200);

      expect(await storedSeats(event.id)).toBe(seatsLeft + tickets);
    });

    it('stores the cancellation and keeps the booking history', async () => {
      const { booking } = await bookedEvent(2, { ticketPrice: 33.33 });

      expect((await cancel(booking.id)).status).toBe(200);

      expect(await findBooking(booking.id)).toMatchObject({
        user: new Types.ObjectId(owner.id),
        tickets: 2,
        totalPriceInMinorUnits: 6666,
        status: 'cancelled',
        bookedAt: new Date(booking.bookedAt),
        cancelledAt: expect.any(Date) as Date,
      });
    });

    it('makes the seats of a sold-out event bookable again', async () => {
      const event = await createEvent({ seatsAvailable: 4 });
      const booking = await book(owner, event.id, 4);
      expectError(await bookRequest(stranger, event.id, 1), 409, 'NOT_ENOUGH_SEATS');

      expect((await cancel(booking.id)).status).toBe(200);

      expect((await bookRequest(stranger, event.id, 4)).status).toBe(201);
    });

    it('cancels only the given booking, leaving the user’s other bookings confirmed', async () => {
      const event = await createEvent({ seatsAvailable: 30 });
      const [first, second] = [await book(owner, event.id, 2), await book(owner, event.id, 3)];

      expect((await cancel(first.id)).status).toBe(200);

      expect(await findBooking(second.id)).toMatchObject({ status: 'confirmed' });
      expect(await storedSeats(event.id)).toBe(27);
    });
  });

  describe('a rejected cancellation changes nothing', () => {
    it.each([
      ['another user', () => stranger],
      ['an admin', () => admin],
    ])("returns 404 when %s tries to cancel the owner's booking", async (_case, who) => {
      const { event, booking, seatsLeft } = await bookedEvent();
      const before = await findBooking(booking.id);

      const response = await cancel(booking.id, who().token);

      // Same answer as for a booking that does not exist: other users' bookings stay private.
      expectError(response, 404, 'BOOKING_NOT_FOUND');
      await expectUnchanged(booking.id, before, event.id, seatsLeft);
    });

    it('returns 409 when the booking is already cancelled, restoring seats only once', async () => {
      const { event, booking, seatsLeft } = await bookedEvent(3);
      expect((await cancel(booking.id)).status).toBe(200);
      const before = await findBooking(booking.id);

      expectError(await cancel(booking.id), 409, 'BOOKING_ALREADY_CANCELLED');
      await expectUnchanged(booking.id, before, event.id, seatsLeft + 3);
    });

    it('returns 409 once the event has started', async () => {
      const { event, booking, seatsLeft } = await bookedEvent();
      await startEvent(event.id);
      const before = await findBooking(booking.id);

      expectError(await cancel(booking.id), 409, 'EVENT_ALREADY_STARTED');
      await expectUnchanged(booking.id, before, event.id, seatsLeft);
    });

    it('returns 404 for a booking that does not exist', async () => {
      const { event, booking, seatsLeft } = await bookedEvent();
      const before = await findBooking(booking.id);

      expectError(await cancel(new Types.ObjectId().toString()), 404, 'BOOKING_NOT_FOUND');
      await expectUnchanged(booking.id, before, event.id, seatsLeft);
    });

    it('returns 404 when given an event id instead of a booking id', async () => {
      const { event } = await bookedEvent();

      expectError(await cancel(event.id), 404, 'BOOKING_NOT_FOUND');
    });

    it.each(['not-an-id', '123', 'zzzzzzzzzzzzzzzzzzzzzzzz'])(
      'returns 400 for the malformed id %p',
      async (id) => {
        const response = await cancel(id);

        expectError(response, 400, 'VALIDATION_ERROR');
        expect(bodyOf(response).error.details).toEqual([expect.objectContaining({ field: 'id' })]);
      },
    );

    it('returns 401 without a token', async () => {
      const { event, booking, seatsLeft } = await bookedEvent();
      const before = await findBooking(booking.id);

      expectError(await cancel(booking.id, null), 401, 'AUTHENTICATION_REQUIRED');
      await expectUnchanged(booking.id, before, event.id, seatsLeft);
    });

    it('returns 401 for an invalid token', async () => {
      const { event, booking, seatsLeft } = await bookedEvent();
      const before = await findBooking(booking.id);

      expectError(await cancel(booking.id, 'not.a.jwt'), 401, 'INVALID_TOKEN');
      await expectUnchanged(booking.id, before, event.id, seatsLeft);
    });
  });

  describe('concurrency', () => {
    it('restores the seats only once when the same booking is cancelled simultaneously', async () => {
      const { event, booking, seatsLeft } = await bookedEvent(4);
      const attempts = randomInt(5, 10);

      const responses = await Promise.all(
        Array.from({ length: attempts }, () => cancel(booking.id)),
      );

      const statuses = responses.map((response) => response.status).sort();
      expect(statuses).toEqual([200, ...Array<number>(attempts - 1).fill(409)]);
      responses
        .filter((response) => response.status === 409)
        .forEach((response) => expectError(response, 409, 'BOOKING_ALREADY_CANCELLED'));
      expect(await storedSeats(event.id)).toBe(seatsLeft + 4);
    });

    it('keeps seats exact when bookings, cancellations and seat additions race', async () => {
      const initial = randomInt(5, 15);
      const event = await createEvent({ seatsAvailable: initial });
      const existing = [];
      for (let i = 0; i < 4; i += 1) existing.push(await book(owner, event.id, randomInt(1, 2)));
      const newRequests = Array.from({ length: 8 }, () => randomInt(1, 4));
      const additions = Array.from({ length: 3 }, () => randomInt(1, 5));

      const responses = await Promise.all([
        ...existing.map((booking) => cancel(booking.id)),
        ...newRequests.map((tickets) => bookRequest(stranger, event.id, tickets)),
        ...additions.map((seats) => addSeats(event.id, seats)),
      ]);

      // Cancellations and additions always succeed; bookings either succeed or find no seats.
      const [cancels, bookings, adds] = [
        responses.slice(0, existing.length),
        responses.slice(existing.length, existing.length + newRequests.length),
        responses.slice(existing.length + newRequests.length),
      ];
      expect(cancels.map((response) => response.status)).toEqual(existing.map(() => 200));
      expect(adds.map((response) => response.status)).toEqual(additions.map(() => 200));
      bookings
        .filter((response) => response.status !== 201)
        .forEach((response) => expectError(response, 409, 'NOT_ENOUGH_SEATS'));

      // Seats left plus seats held by confirmed bookings always equals every seat ever offered.
      const confirmed = await bookingsCollection()
        .find({ event: new Types.ObjectId(event.id), status: 'confirmed' })
        .toArray();
      const held = sum(confirmed.map((booking) => booking.tickets as number));
      expect(await storedSeats(event.id)).toBe(initial + sum(additions) - held);
      expect(held).toBe(sum(newRequests.filter((_tickets, i) => bookings[i].status === 201)));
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

    it('keeps the seats unchanged when the booking cannot be marked as cancelled', async () => {
      const { event, booking, seatsLeft } = await bookedEvent(3);
      const before = await findBooking(booking.id);
      await rejectWritesTo('bookings', { status: 'confirmed' });

      expectError(await cancel(booking.id), 500, 'INTERNAL_ERROR');

      await expectUnchanged(booking.id, before, event.id, seatsLeft);
    });

    it('keeps the booking confirmed when the seats cannot be restored', async () => {
      const { event, booking, seatsLeft } = await bookedEvent(3);
      const before = await findBooking(booking.id);
      await rejectWritesTo('events', { seatsAvailable: seatsLeft });

      expectError(await cancel(booking.id), 500, 'INTERNAL_ERROR');

      await expectUnchanged(booking.id, before, event.id, seatsLeft);
    });
  });

  describe('event changes and booking history', () => {
    const deleteEvent = (eventId: string) =>
      withToken(request(app).delete(`/api/events/${eventId}`), admin.token);

    it('still refuses to delete an event whose bookings are all cancelled, keeping the history', async () => {
      const { event, booking } = await bookedEvent(2);
      expect((await cancel(booking.id)).status).toBe(200);

      expectError(await deleteEvent(event.id), 409, 'EVENT_HAS_BOOKINGS');

      expect(await findBooking(booking.id)).toMatchObject({ status: 'cancelled' });
      expect(await storedSeats(event.id)).toBeDefined();
    });

    it('never changes the seat count when other details are edited during bookings and cancellations', async () => {
      const initial = randomInt(10, 20);
      const event = await createEvent({ seatsAvailable: initial });
      const existing = [await book(owner, event.id, 2), await book(owner, event.id, 1)];

      const responses = await Promise.all([
        ...existing.map((booking) => cancel(booking.id)),
        bookRequest(stranger, event.id, 3),
        updateEvent(event.id, { name: 'Renamed Mid-Sale', ticketPrice: 12 }),
        updateEvent(event.id, { venue: 'Moved Venue' }),
      ]);

      expect(responses.map((response) => response.status)).toEqual([200, 200, 201, 200, 200]);
      expect(await storedSeats(event.id)).toBe(initial - 3);
    });
  });
});
