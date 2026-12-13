import { z } from 'zod';
import { nonBlankString, requiredNumber, requiredString } from '../../http/schema-fields';
import { isWholeMinorUnits } from './money';

/**
 * The fields of an event, as required by the assignment. Only these are accepted, so clients
 * cannot set ids or other internal fields. Category is free text: the assignment's list
 * (concert, conference, sports, theatre) is given as examples.
 */
export const createEventSchema = z.strictObject({
  code: nonBlankString().toUpperCase(),
  name: nonBlankString(),
  venue: nonBlankString(),
  category: nonBlankString(),
  // A full date and time with a time zone ("Z" or an offset): a local time without one
  // would mean different moments on different servers.
  dateTime: requiredString()
    .pipe(
      z.iso.datetime({ offset: true, error: 'must be an ISO 8601 date and time with a time zone' }),
    )
    .transform((value) => new Date(value))
    .refine((date) => !Number.isNaN(date.getTime()), 'must be a real calendar date'),
  ticketPrice: requiredNumber()
    .min(0, 'must not be negative')
    .refine(isWholeMinorUnits, 'must have at most two decimal places'),
  seatsAvailable: requiredNumber().int('must be a whole number').min(0, 'must not be negative'),
});

export type CreateEventInput = z.output<typeof createEventSchema>;
