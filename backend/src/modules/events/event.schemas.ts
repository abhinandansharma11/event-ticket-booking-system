import { z } from 'zod';
import {
  nonBlankString,
  objectIdString,
  requiredNumber,
  requiredString,
  wholeNumber,
} from '../../http/schema-fields';
import { isWholeMinorUnits } from './money';

/**
 * A full date and time with a time zone ("Z" or an offset), as a Date. A local time without
 * one would mean different moments on different servers.
 */
const dateTime = (input: z.ZodType<string> = requiredString()) =>
  input
    .pipe(
      z.iso.datetime({ offset: true, error: 'must be an ISO 8601 date and time with a time zone' }),
    )
    .transform((value) => new Date(value))
    .refine((date) => !Number.isNaN(date.getTime()), 'must be a real calendar date');

/** A non-negative amount with at most two decimals, so it is a whole number of minor units. */
const priceAmount = (input: z.ZodType<number> = requiredNumber()) =>
  input.pipe(
    z
      .number()
      .min(0, 'must not be negative')
      .refine(isWholeMinorUnits, 'must have at most two decimal places'),
  );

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
  dateTime: dateTime(),
  ticketPrice: priceAmount(),
  seatsAvailable: wholeNumber().min(0, 'must not be negative'),
});

/**
 * PUT /api/events/:id body: any of the creation fields, at least one, each with the creation
 * rules. Ids and unknown fields stay rejected, so they cannot be overwritten.
 */
export const updateEventSchema = createEventSchema
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, 'must include at least one field');

/** POST /api/events/:id/add-seats body: seats are only ever added, never set to a total. */
export const addSeatsSchema = z.strictObject({
  seats: wholeNumber().min(1, 'must be at least 1'),
});

/** Route parameters of the endpoints that address one event. */
export const eventIdParamsSchema = z.object({ id: objectIdString() });

/** A single query-string value; a repeated parameter arrives as an array and is rejected. */
const queryValue = () => z.string({ error: 'must be given once, as a single value' });

/** Search forms send every field, so a blank value means "no filter" rather than an error. */
const optionalFilter = <Schema extends z.ZodType>(schema: Schema) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    schema.optional(),
  );

const queryAmount = () =>
  queryValue()
    .trim()
    .regex(/^\d+(\.\d+)?$/, 'must be a non-negative amount, e.g. 49.99')
    .transform(Number);

/**
 * Query parameters of GET /api/events/search. Unknown or repeated parameters are rejected,
 * which also blocks operator-style keys such as `name[$ne]`.
 */
export const searchEventsSchema = z
  .strictObject({
    name: optionalFilter(queryValue().trim()),
    venue: optionalFilter(queryValue().trim()),
    category: optionalFilter(queryValue().trim()),
    from: optionalFilter(dateTime(queryValue().trim())),
    to: optionalFilter(dateTime(queryValue().trim())),
    minPrice: optionalFilter(priceAmount(queryAmount())),
    maxPrice: optionalFilter(priceAmount(queryAmount())),
  })
  .superRefine(({ from, to, minPrice, maxPrice }, context) => {
    if (from && to && from > to) {
      context.addIssue({ code: 'custom', path: ['to'], message: 'must not be before from' });
    }
    if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
      context.addIssue({
        code: 'custom',
        path: ['maxPrice'],
        message: 'must not be less than minPrice',
      });
    }
  });

export type CreateEventInput = z.output<typeof createEventSchema>;
export type UpdateEventInput = z.output<typeof updateEventSchema>;
export type EventSearchFilters = z.output<typeof searchEventsSchema>;
