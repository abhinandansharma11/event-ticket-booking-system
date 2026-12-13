import { isDuplicateKeyError } from '../../db/errors';
import { ConflictError } from '../../errors/app-error';
import { EventModel } from './event.model';
import type { CreateEventInput } from './event.schemas';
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
