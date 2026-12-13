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

const DAY = 24 * 60 * 60 * 1000;
const fromNow = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

const eventsCollection = () => mongoose.connection.collection('events');
const findStored = (id: string) => eventsCollection().findOne({ _id: new Types.ObjectId(id) });

interface PublicEvent extends EventInput {
  id: string;
}
interface ResponseBody {
  event: PublicEvent;
  events: PublicEvent[];
  error: { code: string; message: string; details: { field: string; message: string }[] };
}
const bodyOf = (response: Response) => response.body as ResponseBody;

describe('event update and deletion', () => {
  const app = createApp({ auth: buildAuthSettings() });
  let testDatabase: TestDatabase;
  let admin: LoggedInUser;
  let user: LoggedInUser;

  const withToken = (call: request.Test, token: string | null) =>
    token === null ? call : call.set('Authorization', `Bearer ${token}`);

  /** Creates an event through the real admin endpoint and returns it as the API does. */
  const createEvent = async (input: EventInput = buildEventInput()) => {
    const response = await withToken(request(app).post('/api/events'), admin.token).send(input);
    expect(response.status).toBe(201);
    return bodyOf(response).event;
  };

  const updateEvent = (id: string, body: object, token: string | null = admin.token) =>
    withToken(request(app).put(`/api/events/${id}`), token).send(body);

  const deleteEvent = (id: string, token: string | null = admin.token) =>
    withToken(request(app).delete(`/api/events/${id}`), token);

  const expectError = (response: Response, status: number, code: string) => {
    expect(response.status).toBe(status);
    expect(bodyOf(response).error).toMatchObject({ code, message: expect.any(String) as string });
  };

  const missingId = () => new Types.ObjectId().toString();

  beforeAll(async () => {
    testDatabase = await startTestDatabase();
    await connectToDatabase(testDatabase.uri);
    await mongoose.connection.syncIndexes();
    admin = await createLoggedInAdmin(app);
    user = await createLoggedInUser(app);
  }, 120_000);

  afterEach(async () => {
    await eventsCollection().deleteMany({});
  });

  afterAll(async () => {
    await disconnectFromDatabase();
    await testDatabase.stop();
  });

  describe('PUT /api/events/:id', () => {
    it('updates every detail of an event and returns it', async () => {
      const event = await createEvent();
      const changes = buildEventInput({ dateTime: '2031-09-01T18:00:00+05:30' });

      const response = await updateEvent(event.id, changes);

      expect(response.status).toBe(200);
      expect(bodyOf(response).event).toEqual({
        ...changes,
        id: event.id,
        dateTime: '2031-09-01T12:30:00.000Z',
      });
    });

    it('persists the new values in MongoDB, with the price in minor units', async () => {
      const event = await createEvent();
      const changes = buildEventInput({ ticketPrice: 0.29, seatsAvailable: 42 });

      const response = await updateEvent(event.id, changes);

      expect(response.status).toBe(200);
      expect(await findStored(event.id)).toMatchObject({
        code: changes.code,
        name: changes.name,
        venue: changes.venue,
        category: changes.category,
        dateTime: new Date(changes.dateTime),
        ticketPriceInMinorUnits: 29,
        seatsAvailable: 42,
      });
    });

    it.each<[string, Partial<EventInput>]>([
      ['only the price', { ticketPrice: 1250.5 }],
      ['only the venue', { venue: 'Lakeside Amphitheatre' }],
      ['only the date', { dateTime: fromNow(60 * DAY) }],
      ['the seats down to zero (sold out)', { seatsAvailable: 0 }],
    ])('updates %s and leaves the other fields unchanged', async (_case, changes) => {
      const event = await createEvent();

      const response = await updateEvent(event.id, changes);

      expect(response.status).toBe(200);
      expect(bodyOf(response).event).toEqual({ ...event, ...changes });
    });

    it('normalises the code and trims text, as on creation', async () => {
      const event = await createEvent();

      const response = await updateEvent(event.id, {
        code: '  late-show-7 ',
        name: '  Late Show  ',
      });

      expect(response.status).toBe(200);
      expect(bodyOf(response).event).toMatchObject({ code: 'LATE-SHOW-7', name: 'Late Show' });
    });

    it.each([
      ['exactly', (code: string) => code],
      ['in another letter case with spaces', (code: string) => ` ${code.toLowerCase()} `],
    ])('lets an event keep its own code, given %s', async (_case, sameCode) => {
      const event = await createEvent();

      const response = await updateEvent(event.id, { code: sameCode(event.code), name: 'Renamed' });

      expect(response.status).toBe(200);
      expect(bodyOf(response).event).toMatchObject({ code: event.code, name: 'Renamed' });
    });

    describe('with a code that belongs to another event', () => {
      it('returns 409 and leaves both events unchanged', async () => {
        const [first, second] = [await createEvent(), await createEvent()];
        const before = [await findStored(first.id), await findStored(second.id)];

        const response = await updateEvent(first.id, { code: second.code.toLowerCase() });

        expectError(response, 409, 'EVENT_CODE_ALREADY_EXISTS');
        expect([await findStored(first.id), await findStored(second.id)]).toEqual(before);
      });

      it('lets only one of two simultaneous updates take the same new code', async () => {
        const [first, second] = [await createEvent(), await createEvent()];
        const code = buildEventInput().code;

        const responses = await Promise.all([
          updateEvent(first.id, { code }),
          updateEvent(second.id, { code }),
        ]);

        expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
        expect(await eventsCollection().countDocuments({ code })).toBe(1);
      });
    });

    describe('with invalid details', () => {
      it.each<[string, object, string]>([
        ['the name is blank', { name: '  ' }, 'name'],
        ['the code is blank', { code: '' }, 'code'],
        ['the category is not a string', { category: 7 }, 'category'],
        ['the date has no time zone', { dateTime: '2031-05-01T10:00:00' }, 'dateTime'],
        ['the date is not a real day', { dateTime: '2031-04-31T10:00:00Z' }, 'dateTime'],
        ['the price is negative', { ticketPrice: -0.01 }, 'ticketPrice'],
        ['the price has three decimals', { ticketPrice: 9.999 }, 'ticketPrice'],
        ['the seat count is negative', { seatsAvailable: -3 }, 'seatsAvailable'],
        ['the seat count is fractional', { seatsAvailable: 10.5 }, 'seatsAvailable'],
        ['a field is null', { venue: null }, 'venue'],
        ['the id is changed', { id: missingId() }, 'id'],
        ['the internal _id is changed', { _id: missingId() }, '_id'],
        ['an unknown field is sent', { featured: true }, 'featured'],
      ])('returns 400 when %s, leaving the event unchanged', async (_case, body, field) => {
        const event = await createEvent();
        const before = await findStored(event.id);

        const response = await updateEvent(event.id, { name: 'Should Not Apply', ...body });

        expectError(response, 400, 'VALIDATION_ERROR');
        expect(bodyOf(response).error.details).toEqual(
          expect.arrayContaining([expect.objectContaining({ field })]),
        );
        expect(await findStored(event.id)).toEqual(before);
      });

      it('returns 400 when there is nothing to update', async () => {
        const event = await createEvent();

        expectError(await updateEvent(event.id, {}), 400, 'VALIDATION_ERROR');
      });
    });

    it.each(['not-an-id', '123', 'zzzzzzzzzzzzzzzzzzzzzzzz'])(
      'returns 400 for the malformed id %p',
      async (id) => {
        const response = await updateEvent(id, { name: 'Anything' });

        expectError(response, 400, 'VALIDATION_ERROR');
        expect(bodyOf(response).error.details).toEqual([expect.objectContaining({ field: 'id' })]);
      },
    );

    it('returns 404 for an event that does not exist, creating nothing', async () => {
      const response = await updateEvent(missingId(), buildEventInput());

      expectError(response, 404, 'EVENT_NOT_FOUND');
      expect(await eventsCollection().countDocuments()).toBe(0);
    });
  });

  describe('DELETE /api/events/:id', () => {
    it('deletes the event and returns 204 with no body', async () => {
      const event = await createEvent();

      const response = await deleteEvent(event.id);

      expect(response.status).toBe(204);
      expect(response.text).toBe('');
      expect(await findStored(event.id)).toBeNull();
    });

    it('removes the event from listing and search results', async () => {
      const event = await createEvent(buildEventInput({ name: 'Vanishing Act' }));
      await deleteEvent(event.id);

      const listed = await withToken(request(app).get('/api/events'), user.token);
      const searched = await withToken(
        request(app).get('/api/events/search').query({ name: 'vanishing' }),
        user.token,
      );

      expect(listed.status).toBe(200);
      expect(bodyOf(listed).events).toEqual([]);
      expect(searched.status).toBe(200);
      expect(bodyOf(searched).events).toEqual([]);
    });

    it('leaves every other event untouched', async () => {
      const [doomed, kept, alsoKept] = [
        await createEvent(),
        await createEvent(),
        await createEvent(),
      ];
      const before = [await findStored(kept.id), await findStored(alsoKept.id)];

      await deleteEvent(doomed.id);

      expect([await findStored(kept.id), await findStored(alsoKept.id)]).toEqual(before);
      expect(await eventsCollection().countDocuments()).toBe(2);
    });

    it('returns 404 for an event that does not exist', async () => {
      await createEvent();

      expectError(await deleteEvent(missingId()), 404, 'EVENT_NOT_FOUND');
      expect(await eventsCollection().countDocuments()).toBe(1);
    });

    it('returns 404 when the same event is deleted twice', async () => {
      const event = await createEvent();
      await deleteEvent(event.id);

      expectError(await deleteEvent(event.id), 404, 'EVENT_NOT_FOUND');
    });

    it('returns 400 for a malformed id', async () => {
      expectError(await deleteEvent('not-an-id'), 400, 'VALIDATION_ERROR');
    });

    // Bookings do not exist yet: the booking cycle decides and tests what happens here.
    it.todo('rejects deleting an event that still has confirmed bookings');
  });

  describe('access control', () => {
    it.each([
      ['PUT', (id: string, token: string | null) => updateEvent(id, { name: 'Hijacked' }, token)],
      ['DELETE', (id: string, token: string | null) => deleteEvent(id, token)],
    ])('%s returns 401 without a token and changes nothing', async (_method, send) => {
      const event = await createEvent();
      const before = await findStored(event.id);

      expectError(await send(event.id, null), 401, 'AUTHENTICATION_REQUIRED');
      expect(await findStored(event.id)).toEqual(before);
    });

    it.each([
      ['PUT', (id: string, token: string | null) => updateEvent(id, { name: 'Hijacked' }, token)],
      ['DELETE', (id: string, token: string | null) => deleteEvent(id, token)],
    ])('%s returns 403 for a regular user and changes nothing', async (_method, send) => {
      const event = await createEvent();
      const before = await findStored(event.id);

      expectError(await send(event.id, user.token), 403, 'FORBIDDEN');
      expect(await findStored(event.id)).toEqual(before);
    });
  });
});
