import { escapeRegex } from '../../db/escape-regex';
import { isDuplicateKeyError } from '../../db/errors';
import { ConflictError } from '../../errors/app-error';
import { EventModel } from './event.model';
import type { CreateEventInput, EventSearchFilters } from './event.schemas';
import { fromMinorUnits, toMinorUnits } from './money';

export interface PublicEvent {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  ticketPrice: number;
  seatsAvailable: number;
}

export async function createEvent({
  ticketPrice,
  ...details
}: CreateEventInput): Promise<PublicEvent> {
  try {
    // No "is the code taken?" pre-check: the unique index rejects duplicates atomically.
    const event = await EventModel.create({
      ...details,
      ticketPriceInMinorUnits: toMinorUnits(ticketPrice),
    });
    return toPublicEvent(event);
  } catch (error) {
    if (isDuplicateKeyError(error, 'code')) {
      throw new ConflictError(
        'EVENT_CODE_ALREADY_EXISTS',
        `An event with the code ${details.code} already exists`,
      );
    }
    throw error;
  }
}

/**
 * Upcoming events (starting after `now`, sold out or not) that match every given filter,
 * soonest first. Filtering and sorting run in MongoDB. Text is matched literally:
 * name and venue anywhere in the value, category as the whole value, all ignoring case.
 * Ranges include their boundaries.
 */
export async function findUpcomingEvents(
  { name, venue, category, from, to, minPrice, maxPrice }: EventSearchFilters = {},
  now: Date = new Date(),
): Promise<PublicEvent[]> {
  const startsAt: Record<string, Date> = { $gt: now };
  if (from) startsAt.$gte = from;
  if (to) startsAt.$lte = to;

  const price: Record<string, number> = {};
  if (minPrice !== undefined) price.$gte = toMinorUnits(minPrice);
  if (maxPrice !== undefined) price.$lte = toMinorUnits(maxPrice);

  const events = await EventModel.find({
    dateTime: startsAt,
    ...(name && { name: containing(name) }),
    ...(venue && { venue: containing(venue) }),
    ...(category && { category: { $regex: `^${escapeRegex(category)}$`, $options: 'i' } }),
    ...(Object.keys(price).length > 0 && { ticketPriceInMinorUnits: price }),
  }).sort({ dateTime: 1, _id: 1 });

  return events.map(toPublicEvent);
}

const containing = (text: string) => ({ $regex: escapeRegex(text), $options: 'i' });

function toPublicEvent(event: {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: string;
  dateTime: Date;
  ticketPriceInMinorUnits: number;
  seatsAvailable: number;
}): PublicEvent {
  return {
    id: event.id,
    code: event.code,
    name: event.name,
    venue: event.venue,
    category: event.category,
    dateTime: event.dateTime.toISOString(),
    ticketPrice: fromMinorUnits(event.ticketPriceInMinorUnits),
    seatsAvailable: event.seatsAvailable,
  };
}
