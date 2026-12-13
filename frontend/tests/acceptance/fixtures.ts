import { HttpResponse } from 'msw';
import type { PublicEvent } from '../../src/features/events/events-api';
import { buildId } from '../helpers/auth';
import { API } from '../msw-server';

export const EVENTS_API = `${API}/api/events`;
export const BOOKINGS_API = `${API}/api/bookings`;

export function buildEvent(overrides: Partial<PublicEvent> = {}): PublicEvent {
  return {
    id: buildId(),
    code: buildId().slice(0, 8).toUpperCase(),
    name: 'Harbour Theatre Evening',
    venue: 'Harbour Hall',
    category: 'Theatre',
    dateTime: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    ticketPrice: 28.5,
    seatsAvailable: 12,
    ...overrides,
  };
}

interface BookingRecord {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  totalPrice: number;
  status: 'confirmed' | 'cancelled';
  bookedAt: string;
  cancelledAt?: string;
}

export function buildBooking(
  event: PublicEvent,
  userId: string,
  overrides: Partial<BookingRecord> = {},
): BookingRecord {
  return {
    id: buildId(),
    userId,
    eventId: event.id,
    tickets: 2,
    totalPrice: 57,
    status: 'confirmed',
    bookedAt: new Date().toISOString(),
    ...overrides,
  };
}

export function eventSummary({ id, code, name, venue, category, dateTime }: PublicEvent) {
  return { id, code, name, venue, category, dateTime };
}

export function apiError(
  status: number,
  code: string,
  message: string,
  details?: { field: string; message: string }[],
) {
  return HttpResponse.json({ error: { code, message, ...(details && { details }) } }, { status });
}

export function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
