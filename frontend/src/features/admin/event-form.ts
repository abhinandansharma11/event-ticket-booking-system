import type { FieldErrors } from '../../lib/forms/validation';
import type { EventInput } from '../events/events-api';

export const TEXT_FIELDS = [
  ['code', 'Event code'],
  ['name', 'Event name'],
  ['venue', 'Venue'],
  ['category', 'Category'],
] as const;

export type EventField = keyof EventInput;
export type EventFormValues = Record<EventField, string>;
export const EVENT_FIELDS: readonly EventField[] = [
  'code',
  'name',
  'venue',
  'category',
  'dateTime',
  'ticketPrice',
  'seatsAvailable',
];

function localDateTime(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function initialEventForm(event?: EventInput): EventFormValues {
  return {
    code: event?.code ?? '',
    name: event?.name ?? '',
    venue: event?.venue ?? '',
    category: event?.category ?? '',
    dateTime: event ? localDateTime(new Date(event.dateTime)) : '',
    ticketPrice: event ? String(event.ticketPrice) : '',
    seatsAvailable: event ? String(event.seatsAvailable) : '',
  };
}

export function readEventForm(values: EventFormValues) {
  const errors: FieldErrors<EventField> = {};
  for (const [field, label] of TEXT_FIELDS) {
    if (!values[field].trim()) errors[field] = `Enter the ${label.toLowerCase()}`;
  }

  const date = new Date(values.dateTime);
  if (
    !values.dateTime ||
    !Number.isFinite(date.getTime()) ||
    localDateTime(date) !== values.dateTime
  ) {
    errors.dateTime = 'Enter a valid local date and time';
  }

  const ticketPrice = Number(values.ticketPrice);
  if (
    !/^(?:\d+|\d*\.\d{1,2})$/.test(values.ticketPrice) ||
    !Number.isSafeInteger(Math.round(ticketPrice * 100))
  ) {
    errors.ticketPrice = 'Enter a non-negative price with up to two decimal places';
  }

  const seatsAvailable = Number(values.seatsAvailable);
  if (!values.seatsAvailable || !Number.isSafeInteger(seatsAvailable) || seatsAvailable < 0) {
    errors.seatsAvailable = 'Enter a whole number of seats, zero or higher';
  }

  const event: EventInput = {
    code: values.code.trim().toUpperCase(),
    name: values.name.trim(),
    venue: values.venue.trim(),
    category: values.category.trim(),
    dateTime: errors.dateTime ? '' : date.toISOString(),
    ticketPrice,
    seatsAvailable,
  };

  return { errors, event };
}

export function eventChanges(values: EventFormValues, initial: EventFormValues, event: EventInput) {
  // Leave unchanged fields out of the PUT, especially seats changed by bookings in the meantime.
  return Object.fromEntries(
    EVENT_FIELDS.filter((field) => values[field] !== initial[field]).map((field) => [
      field,
      event[field],
    ]),
  ) as Partial<EventInput>;
}
