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

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
/** An ISO date relative to the moment the test runs, so tests never go stale. */
const fromNow = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();
/** Shifts an ISO date by a number of milliseconds. */
const shift = (iso: string, offsetMs: number) =>
  new Date(new Date(iso).getTime() + offsetMs).toISOString();

const eventsCollection = () => mongoose.connection.collection('events');

interface PublicEvent extends EventInput {
  id: string;
}
interface ResponseBody {
  events: PublicEvent[];
  error: { code: string; message: string; details: { field: string; message: string }[] };
}
const bodyOf = (response: Response) => response.body as ResponseBody;
/** The codes of the returned events, in order; the request itself must have succeeded. */
const codesOf = (response: Response) => {
  expect(response.status).toBe(200);
  return bodyOf(response).events.map((event) => event.code);
};

describe('event listing and search', () => {
  const app = createApp({ auth: buildAuthSettings() });
  let testDatabase: TestDatabase;
  let admin: LoggedInUser;
  let user: LoggedInUser;

  /** Creates events through the real admin endpoint (past dates are allowed on creation). */
  const createEvents = async (...inputs: EventInput[]) => {
    for (const input of inputs) {
      const response = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${admin.token}`)
        .send(input);
      expect(response.status).toBe(201);
    }
    return inputs;
  };

  const listEvents = (token: string | null = user.token) => {
    const call = request(app).get('/api/events');
    return token === null ? call : call.set('Authorization', `Bearer ${token}`);
  };

  const searchEvents = (
    query: Record<string, string> | string,
    token: string | null = user.token,
  ) => {
    const call = request(app).get('/api/events/search').query(query);
    return token === null ? call : call.set('Authorization', `Bearer ${token}`);
  };

  const expectError = (response: Response, status: number, code: string) => {
    expect(response.status).toBe(status);
    expect(bodyOf(response).error).toMatchObject({ code, message: expect.any(String) as string });
  };

  /** Everything stored, in a stable order, to prove that reads change nothing. */
  const snapshotEvents = () => eventsCollection().find().sort({ code: 1 }).toArray();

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

  describe('GET /api/events', () => {
    it.each([
      ['a regular user', () => user],
      ['an administrator', () => admin],
    ])('lists upcoming events for %s', async (_case, who) => {
      const [upcoming] = await createEvents(
        buildEventInput({ dateTime: fromNow(3 * DAY) }),
        buildEventInput({ dateTime: fromNow(-3 * DAY) }),
      );

      const response = await listEvents(who().token);

      expect(response.status).toBe(200);
      expect(bodyOf(response).events).toEqual([{ ...upcoming, id: expect.any(String) as string }]);
    });

    it('excludes events that have already started, even a minute ago', async () => {
      const [startsSoon] = await createEvents(
        buildEventInput({ dateTime: fromNow(5 * MINUTE) }),
        buildEventInput({ dateTime: fromNow(-1 * MINUTE) }),
        buildEventInput({ dateTime: fromNow(-365 * DAY) }),
      );

      expect(codesOf(await listEvents())).toEqual([startsSoon.code]);
    });

    it('keeps sold-out upcoming events visible', async () => {
      const [soldOut] = await createEvents(
        buildEventInput({ dateTime: fromNow(2 * DAY), seatsAvailable: 0 }),
      );

      const response = await listEvents();

      expect(response.status).toBe(200);
      expect(bodyOf(response).events).toEqual([
        expect.objectContaining({ code: soldOut.code, seatsAvailable: 0 }),
      ]);
    });

    it('returns events in chronological order, soonest first', async () => {
      const inputs = await createEvents(
        buildEventInput({ dateTime: fromNow(40 * DAY) }),
        buildEventInput({ dateTime: fromNow(1 * DAY) }),
        buildEventInput({ dateTime: fromNow(90 * DAY) }),
        buildEventInput({ dateTime: fromNow(7 * DAY) }),
      );

      const expectedOrder = [...inputs]
        .sort((a, b) => a.dateTime.localeCompare(b.dateTime))
        .map((event) => event.code);
      expect(codesOf(await listEvents())).toEqual(expectedOrder);
    });

    it('returns an empty list when there are no events', async () => {
      const response = await listEvents();

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ events: [] });
    });

    it('returns 401 without a token', async () => {
      expectError(await listEvents(null), 401, 'AUTHENTICATION_REQUIRED');
    });

    it('does not change any stored event', async () => {
      await createEvents(buildEventInput(), buildEventInput({ dateTime: fromNow(-DAY) }));
      const before = await snapshotEvents();

      const response = await listEvents();

      expect(response.status).toBe(200);
      expect(await snapshotEvents()).toEqual(before);
    });
  });

  describe('GET /api/events/search', () => {
    /** A small, varied catalogue created fresh for every test. */
    let catalogue: Record<
      'jazzNight' | 'jazzBrunch' | 'summit' | 'derby' | 'meetup' | 'pastJazz',
      EventInput
    >;

    beforeEach(async () => {
      const [jazzNight, jazzBrunch, summit, derby, meetup, pastJazz] = await createEvents(
        buildEventInput({
          name: 'Monsoon Jazz Night',
          venue: 'Riverside Arena',
          category: 'concert',
          dateTime: fromNow(2 * DAY),
          ticketPrice: 49.99,
        }),
        buildEventInput({
          name: 'Jazz Brunch Social',
          venue: 'Old Town Playhouse',
          category: 'concert',
          dateTime: fromNow(5 * DAY),
          ticketPrice: 15,
        }),
        buildEventInput({
          name: 'Cloud Native Summit',
          venue: 'Convention Centre Hall B',
          category: 'conference',
          dateTime: fromNow(10 * DAY),
          ticketPrice: 250,
        }),
        buildEventInput({
          name: 'City Derby',
          venue: 'Northgate Stadium',
          category: 'sports',
          dateTime: fromNow(20 * DAY),
          ticketPrice: 0,
        }),
        buildEventInput({
          name: 'C++ Meetup (Advanced)',
          venue: 'Riverside Arena Annex',
          category: 'Conference',
          dateTime: fromNow(30 * DAY),
          ticketPrice: 50,
        }),
        buildEventInput({
          name: 'Jazz Classics Revival',
          venue: 'Riverside Arena',
          category: 'concert',
          dateTime: fromNow(-3 * DAY),
          ticketPrice: 20,
        }),
      );
      catalogue = { jazzNight, jazzBrunch, summit, derby, meetup, pastJazz };
    });

    const codes = (...keys: (keyof typeof catalogue)[]) => keys.map((key) => catalogue[key].code);

    const expectMatches = async (
      query: Record<string, string> | string,
      ...expected: (keyof typeof catalogue)[]
    ) => {
      const response = await searchEvents(query);
      expect(codesOf(response)).toEqual(codes(...expected));
    };

    it('returns the full public details of each match', async () => {
      const response = await searchEvents({ name: 'derby' });

      expect(response.status).toBe(200);
      expect(bodyOf(response).events).toEqual([
        { ...catalogue.derby, id: expect.any(String) as string },
      ]);
    });

    it('returns every upcoming event, soonest first, when no filter is given', async () => {
      await expectMatches({}, 'jazzNight', 'jazzBrunch', 'summit', 'derby', 'meetup');
    });

    describe('by text', () => {
      it.each<[string, Record<string, string>, (keyof typeof catalogue)[]]>([
        ['a partial name', { name: 'jazz' }, ['jazzNight', 'jazzBrunch']],
        ['a name in another letter case', { name: 'JAZZ NIGHT' }, ['jazzNight']],
        ['a partial venue', { venue: 'riverside' }, ['jazzNight', 'meetup']],
        ['a venue in another letter case', { venue: 'ARENA annex' }, ['meetup']],
        ['a category, ignoring letter case', { category: 'conference' }, ['summit', 'meetup']],
        ['a category in upper case', { category: 'SPORTS' }, ['derby']],
      ])('matches %s', async (_case, query, expected) => {
        await expectMatches(query, ...expected);
      });

      it('matches a category only as a whole word, not a fragment', async () => {
        await expectMatches({ category: 'conf' });
      });

      // A search form typically sends every field, including the ones left empty.
      it('ignores filters that are left blank', async () => {
        await expectMatches(
          { name: '', venue: '   ', category: '', from: '', to: '', minPrice: '', maxPrice: ' ' },
          'jazzNight',
          'jazzBrunch',
          'summit',
          'derby',
          'meetup',
        );
      });
    });

    describe('by date range (inclusive)', () => {
      it('includes events exactly at both boundaries', async () => {
        await expectMatches(
          { from: catalogue.jazzNight.dateTime, to: catalogue.summit.dateTime },
          'jazzNight',
          'jazzBrunch',
          'summit',
        );
      });

      it('excludes events just outside the boundaries', async () => {
        await expectMatches(
          {
            from: shift(catalogue.jazzNight.dateTime, 1),
            to: shift(catalogue.summit.dateTime, -1),
          },
          'jazzBrunch',
        );
      });

      it('accepts only a start or only an end', async () => {
        await expectMatches({ from: catalogue.derby.dateTime }, 'derby', 'meetup');
        await expectMatches({ to: catalogue.jazzBrunch.dateTime }, 'jazzNight', 'jazzBrunch');
      });

      it('accepts dates written with a time-zone offset', async () => {
        const start = new Date(catalogue.summit.dateTime);
        const withOffset = new Date(start.getTime() + 5.5 * 60 * MINUTE)
          .toISOString()
          .replace('Z', '+05:30');

        await expectMatches({ from: withOffset, to: withOffset }, 'summit');
      });

      it('never returns past events, even when the range covers them', async () => {
        await expectMatches(
          { name: 'jazz', from: fromNow(-30 * DAY), to: fromNow(30 * DAY) },
          'jazzNight',
          'jazzBrunch',
        );
      });
    });

    describe('by ticket price range (inclusive)', () => {
      it.each<[string, Record<string, string>, (keyof typeof catalogue)[]]>([
        [
          'a range with events on both boundaries',
          { minPrice: '15', maxPrice: '50' },
          ['jazzNight', 'jazzBrunch', 'meetup'],
        ],
        ['a minimum only', { minPrice: '50' }, ['summit', 'meetup']],
        ['a minimum one cent above a price', { minPrice: '50.01' }, ['summit']],
        ['a maximum of zero (free events)', { maxPrice: '0' }, ['derby']],
        ['a maximum one cent below a price', { maxPrice: '49.98' }, ['jazzBrunch', 'derby']],
        ['an exact price', { minPrice: '49.99', maxPrice: '49.99' }, ['jazzNight']],
      ])('matches %s', async (_case, query, expected) => {
        await expectMatches(query, ...expected);
      });
    });

    describe('with several filters', () => {
      it.each<[string, Record<string, string>, (keyof typeof catalogue)[]]>([
        ['category and maximum price', { category: 'concert', maxPrice: '20' }, ['jazzBrunch']],
        ['name and venue', { name: 'jazz', venue: 'riverside' }, ['jazzNight']],
        ['venue and date range', { venue: 'riverside', from: fromNow(3 * DAY) }, ['meetup']],
        [
          'every filter at once',
          {
            name: 'summit',
            venue: 'convention',
            category: 'conference',
            from: fromNow(DAY),
            to: fromNow(15 * DAY),
            minPrice: '100',
            maxPrice: '300',
          },
          ['summit'],
        ],
      ])('requires all of them to match: %s', async (_case, query, expected) => {
        await expectMatches(query, ...expected);
      });

      it('returns an empty list when nothing matches', async () => {
        await expectMatches({ category: 'sports', minPrice: '1' });
      });
    });

    describe('with search text that looks like a pattern', () => {
      it.each([
        ['".*" (matches no name literally)', '.*', []],
        ['"C++"', 'C++', ['meetup']],
        ['"(Advanced)"', '(Advanced)', ['meetup']],
        ['an unclosed bracket', '[', []],
        ['a catastrophic backtracking pattern', '(a+)+$', []],
      ] as [string, string, (keyof typeof catalogue)[]][])(
        'treats %s as plain text',
        async (_case, name, expected) => {
          await expectMatches({ name }, ...expected);
        },
      );

      it('rejects operator-style parameters such as name[$ne]', async () => {
        const response = await searchEvents('name[$ne]=nothing');

        expectError(response, 400, 'VALIDATION_ERROR');
      });
    });

    describe('with invalid filters', () => {
      it.each<[string, Record<string, string> | string, string]>([
        ['the start is not a date', { from: 'yesterday' }, 'from'],
        ['the end is not a real day', { to: '2031-02-30T00:00:00Z' }, 'to'],
        ['the start has no time zone', { from: '2031-03-01T10:00:00' }, 'from'],
        ['the minimum price is negative', { minPrice: '-1' }, 'minPrice'],
        ['the maximum price is not a number', { maxPrice: 'cheap' }, 'maxPrice'],
        ['a price has more than two decimals', { minPrice: '10.005' }, 'minPrice'],
        ['the date range is reversed', { from: fromNow(5 * DAY), to: fromNow(2 * DAY) }, 'to'],
        ['the price range is reversed', { minPrice: '100', maxPrice: '10' }, 'maxPrice'],
        ['an unknown filter is used', { sort: 'price' }, 'sort'],
        ['a filter is repeated', 'name=jazz&name=summit', 'name'],
      ])('returns 400 when %s', async (_case, query, field) => {
        const response = await searchEvents(query);

        expectError(response, 400, 'VALIDATION_ERROR');
        expect(bodyOf(response).error.details).toEqual(
          expect.arrayContaining([expect.objectContaining({ field })]),
        );
      });
    });

    it('returns 401 without a token', async () => {
      expectError(await searchEvents({ name: 'jazz' }, null), 401, 'AUTHENTICATION_REQUIRED');
    });

    it('does not change any stored event', async () => {
      const before = await snapshotEvents();

      const response = await searchEvents({ name: 'jazz', minPrice: '10', from: fromNow(-DAY) });

      expect(response.status).toBe(200);
      expect(await snapshotEvents()).toEqual(before);
    });
  });
});
