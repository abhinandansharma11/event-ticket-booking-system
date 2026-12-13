import type { FieldErrors } from '../../lib/forms/validation';

export const EMPTY_EVENT_FILTERS = {
  name: '',
  venue: '',
  category: '',
  from: '',
  to: '',
  minPrice: '',
  maxPrice: '',
};

export type EventFilters = typeof EMPTY_EVENT_FILTERS;
export type EventFilterField = keyof EventFilters;
export const EVENT_FILTER_FIELDS = Object.keys(EMPTY_EVENT_FILTERS) as EventFilterField[];

export function readEventFilters(values: EventFilters) {
  const query = new URLSearchParams();
  const errors: FieldErrors<EventFilterField> = {};

  for (const field of ['name', 'venue', 'category'] as const) {
    const value = values[field].trim();
    if (value) query.set(field, value);
  }

  for (const [field, time] of [
    ['from', '00:00:00.000'],
    ['to', '23:59:59.999'],
  ] as const) {
    if (!values[field]) continue;
    // The API accepts instants. Use the entire selected day in the viewer's time zone.
    const instant = new Date(`${values[field]}T${time}`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(values[field]) || !Number.isFinite(instant.getTime())) {
      errors[field] = 'Enter a valid date';
    } else {
      query.set(field, instant.toISOString());
    }
  }

  for (const field of ['minPrice', 'maxPrice'] as const) {
    const value = values[field];
    if (!value) continue;
    if (
      !/^\d+(\.\d{1,2})?$/.test(value) ||
      !Number.isSafeInteger(Math.round(Number(value) * 100))
    ) {
      errors[field] = 'Enter a non-negative price with up to two decimal places';
    } else {
      query.set(field, value);
    }
  }

  if (query.has('from') && query.has('to') && values.from > values.to) {
    errors.to = 'Choose a date on or after the start date';
  }
  if (
    query.has('minPrice') &&
    query.has('maxPrice') &&
    Number(values.minPrice) > Number(values.maxPrice)
  ) {
    errors.maxPrice = 'The maximum price must be at least the minimum price';
  }

  return { query, errors };
}
