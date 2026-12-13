import { randomInt, randomUUID } from 'node:crypto';

export interface EventInput {
  code: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  ticketPrice: number;
  seatsAvailable: number;
}

const DAY_IN_MS = 24 * 60 * 60 * 1000;
const NAMES = ['Monsoon Jazz Night', 'Cloud Native Summit', 'City Derby', 'Hamlet Revisited'];
const VENUES = [
  'Riverside Arena',
  'Convention Centre Hall B',
  'Northgate Stadium',
  'Old Town Playhouse',
];
const CATEGORIES = ['concert', 'conference', 'sports', 'theatre', 'comedy'];

const pick = <T>(values: readonly T[]) => values[randomInt(values.length)];

/** A whole number of minor units (e.g. cents), as a decimal amount: 1999 -> 19.99. */
const randomPrice = () => randomInt(0, 500_000) / 100;

/** A fresh, valid event in the future with a unique code; override any field for a case. */
export function buildEventInput(overrides: Partial<EventInput> = {}): EventInput {
  return {
    code: `EVT-${randomUUID().slice(0, 8).toUpperCase()}`,
    name: pick(NAMES),
    venue: pick(VENUES),
    category: pick(CATEGORIES),
    dateTime: new Date(Date.now() + randomInt(1, 365) * DAY_IN_MS).toISOString(),
    ticketPrice: randomPrice(),
    seatsAvailable: randomInt(1, 5_000),
    ...overrides,
  };
}
