import { escapeRegex } from '../../db/escape-regex';
import { isDuplicateKeyError } from '../../db/errors';
import { ConflictError, NotFoundError } from '../../errors/app-error';
import { EventModel } from './event.model';
import type { CreateEventInput, EventSearchFilters, UpdateEventInput } from './event.schemas';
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
    throw asCodeConflict(error, details.code);
  }
}

/**
 * Applies the given changes in one atomic write: either all of them are stored or none.
 * Code uniqueness is again left to the unique index, which also covers concurrent updates;
 * an event keeping its own code does not conflict with itself.
 *
 * Booking note: seatsAvailable is overwritten as given. Once bookings change seats too,
 * an admin edit can race with them; revisit this when booking is implemented.
 */
export async function updateEvent(
  id: string,
  { ticketPrice, ...details }: UpdateEventInput,
): Promise<PublicEvent> {
  try {
    const event = await EventModel.findByIdAndUpdate(
      id,
      {
        $set: {
          ...details,
          ...(ticketPrice !== undefined && { ticketPriceInMinorUnits: toMinorUnits(ticketPrice) }),
        },
      },
      { returnDocument: 'after', runValidators: true },
    );
    if (!event) throw eventNotFound(id);
    return toPublicEvent(event);
  } catch (error) {
    throw asCodeConflict(error, details.code);
  }
}

/**
 * Booking note: bookings do not exist yet. Before they do, this must refuse to delete an
 * event that still has confirmed bookings (see the todo in the deletion tests).
 */
export async function deleteEvent(id: string): Promise<void> {
  const { deletedCount } = await EventModel.deleteOne({ _id: id });
  if (deletedCount === 0) throw eventNotFound(id);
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

const eventNotFound = (id: string) =>
  new NotFoundError('EVENT_NOT_FOUND', `No event exists with the id ${id}`);

/** Turns a duplicate-code write error into a 409; any other error is returned unchanged. */
function asCodeConflict(error: unknown, code: string | undefined): unknown {
  if (!isDuplicateKeyError(error, 'code')) return error;
  return new ConflictError(
    'EVENT_CODE_ALREADY_EXISTS',
    `An event with the code ${code} already exists`,
  );
}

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
