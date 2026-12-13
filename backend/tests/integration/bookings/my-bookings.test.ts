import { randomInt } from 'node:crypto';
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
  bookings: (PublicBooking & { event: Omit<PublicEvent, 'ticketPrice' | 'seatsAvailable'> })[];
  error: { code: string; message: string };
}
const bodyOf = (response: Response) => response.body as ResponseBody;

describe('GET /api/bookings/me', () => {
  const app = createApp({ auth: buildAuthSettings() });
  let testDatabase: TestDatabase;
  let admin: LoggedInUser;

  const withToken = (call: request.Test, token: string | null) =>
    token === null ? call : call.set('Authorization', `Bearer ${token}`);

  const createEvent = async (overrides: Partial<EventInput> = {}) => {
    const response = await withToken(request(app).post('/api/events'), admin.token).send(
      buildEventInput(overrides),
    );
    expect(response.status).toBe(201);
    return bodyOf(response).event;
  };

  const updateEvent = async (id: string, changes: Partial<EventInput>) => {
    const response = await withToken(request(app).put(`/api/events/${id}`), admin.token).send(
      changes,
    );
    expect(response.status).toBe(200);
  };

  /** Books through the real endpoint, which is the only way bookings come to exist. */
  const book = async (who: LoggedInUser, eventId: string, tickets: number) => {
    const response = await withToken(
      request(app).post(`/api/events/${eventId}/book`),
      who.token,
    ).send({ tickets });
    expect(response.status).toBe(201);
    return bodyOf(response).booking;
  };

  const cancel = (who: LoggedInUser, bookingId: string) =>
    withToken(request(app).post(`/api/bookings/${bookingId}/cancel`), who.token);

  const myBookings = (token: string | null) =>
    withToken(request(app).get('/api/bookings/me'), token);

  /** Fetches the user's bookings, failing on any status but 200. */
  const listBookings = async (who: LoggedInUser) => {
    const response = await myBookings(who.token);
    expect(response.status).toBe(200);
    return bodyOf(response).bookings;
  };

  /** The event summary each booking carries: enough to show it without another request. */
  const summaryOf = ({ id, code, name, venue, category, dateTime }: PublicEvent) => ({
    id,
    code,
    name,
    venue,
    category,
    dateTime,
  });

  beforeAll(async () => {
    testDatabase = await startTestDatabase();
    await connectToDatabase(testDatabase.uri);
    await mongoose.connection.syncIndexes();
    admin = await createLoggedInAdmin(app);
  }, 120_000);

  afterEach(async () => {
    await mongoose.connection.collection('bookings').deleteMany({});
    await mongoose.connection.collection('events').deleteMany({});
  });

  afterAll(async () => {
    await disconnectFromDatabase();
    await testDatabase.stop();
  });

  it('returns an empty list for a user with no bookings', async () => {
    const newcomer = await createLoggedInUser(app);
    const someoneElse = await createLoggedInUser(app);
    await book(someoneElse, (await createEvent()).id, 1);

    const response = await myBookings(newcomer.token);

    expect(response.status).toBe(200);
    expect(bodyOf(response).bookings).toEqual([]);
  });

  it("returns the user's bookings with their details and the event's", async () => {
    const user = await createLoggedInUser(app);
    const event = await createEvent({ ticketPrice: 18.4, seatsAvailable: 50 });
    const booking = await book(user, event.id, 3);

    const response = await myBookings(user.token);

    expect(response.status).toBe(200);
    expect(bodyOf(response).bookings).toEqual([
      { ...booking, totalPrice: 55.2, status: 'confirmed', event: summaryOf(event) },
    ]);
  });

  it('returns only bookings made by the user in the token', async () => {
    const [alice, bob] = [await createLoggedInUser(app), await createLoggedInUser(app)];
    const [first, second] = [await createEvent(), await createEvent()];
    const aliceBookings = [
      await book(alice, first.id, randomInt(1, 5)),
      await book(alice, second.id, randomInt(1, 5)),
    ];
    const bobBooking = await book(bob, first.id, 2);

    const [forAlice, forBob] = [await listBookings(alice), await listBookings(bob)];

    const ids = (bookings: { id: string }[]) => bookings.map(({ id }) => id).sort();
    expect(ids(forAlice)).toEqual(ids(aliceBookings));
    expect(ids(forBob)).toEqual([bobBooking.id]);
    expect(forAlice.every(({ userId }) => userId === alice.id)).toBe(true);
  });

  it("cannot be pointed at another user's bookings", async () => {
    const [alice, bob] = [await createLoggedInUser(app), await createLoggedInUser(app)];
    await book(bob, (await createEvent()).id, 1);

    const response = await withToken(
      request(app).get('/api/bookings/me').query({ userId: bob.id, user: bob.id }),
      alice.token,
    );

    expect(response.status).toBe(200);
    expect(bodyOf(response).bookings).toEqual([]);
  });

  it("shows an admin only the admin's own bookings", async () => {
    const user = await createLoggedInUser(app);
    const event = await createEvent();
    await book(user, event.id, 1);
    const adminBooking = await book(admin, event.id, 2);

    const bookings = await listBookings(admin);

    expect(bookings.map(({ id }) => id)).toEqual([adminBooking.id]);
  });

  it('lists the most recent booking first', async () => {
    const user = await createLoggedInUser(app);
    const events = [await createEvent(), await createEvent(), await createEvent()];
    const made = [];
    for (const event of events) made.push(await book(user, event.id, 1));

    const bookings = await listBookings(user);

    expect(bookings.map(({ id }) => id)).toEqual(made.reverse().map(({ id }) => id));
  });

  it('includes cancelled bookings, marked as cancelled, alongside confirmed ones', async () => {
    const user = await createLoggedInUser(app);
    const event = await createEvent({ seatsAvailable: 20 });
    const kept = await book(user, event.id, 2);
    const dropped = await book(user, event.id, 4);
    expect((await cancel(user, dropped.id)).status).toBe(200);

    const bookings = await listBookings(user);

    expect(bookings).toHaveLength(2);
    expect(bookings.find(({ id }) => id === kept.id)).toMatchObject({ status: 'confirmed' });
    expect(bookings.find(({ id }) => id === kept.id)?.cancelledAt).toBeUndefined();
    expect(bookings.find(({ id }) => id === dropped.id)).toMatchObject({
      status: 'cancelled',
      tickets: 4,
      totalPrice: dropped.totalPrice,
      cancelledAt: expect.any(String) as string,
    });
  });

  it('keeps the price paid when the event price changes, and shows current event details', async () => {
    const user = await createLoggedInUser(app);
    const event = await createEvent({ ticketPrice: 40, seatsAvailable: 10 });
    await book(user, event.id, 2);
    await updateEvent(event.id, { ticketPrice: 65.5, venue: 'Harbour Hall' });

    const [booking] = await listBookings(user);

    expect(booking.totalPrice).toBe(80);
    expect(booking.event.venue).toBe('Harbour Hall');
  });

  it('includes bookings for events that have already taken place', async () => {
    const user = await createLoggedInUser(app);
    const event = await createEvent();
    const booking = await book(user, event.id, 1);
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    await updateEvent(event.id, { dateTime: past });

    const bookings = await listBookings(user);

    expect(bookings.map(({ id }) => id)).toEqual([booking.id]);
    expect(bookings[0].event.dateTime).toBe(past);
  });

  it('returns 401 without a token', async () => {
    const response = await myBookings(null);

    expect(response.status).toBe(401);
    expect(bodyOf(response).error.code).toBe('AUTHENTICATION_REQUIRED');
  });

  it('returns 401 for an invalid token', async () => {
    const response = await myBookings('not.a.jwt');

    expect(response.status).toBe(401);
    expect(bodyOf(response).error.code).toBe('INVALID_TOKEN');
  });
});
