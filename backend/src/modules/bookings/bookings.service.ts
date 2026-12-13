import type { ClientSession } from 'mongoose';
import { runInTransaction } from '../../db/transaction';
import { ConflictError, NotFoundError } from '../../errors/app-error';
import { EventModel } from '../events/event.model';
import { eventNotFound } from '../events/events.service';
import { fromMinorUnits } from '../events/money';
import { BookingModel } from './booking.model';

export interface PublicBooking {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  totalPrice: number;
  status: string;
  bookedAt: string;
  /** Present only on cancelled bookings. */
  cancelledAt?: string;
}

/** The event details shown with a booking; its price is the one paid, on the booking. */
export interface BookedEventSummary {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
}

export interface BookingWithEvent extends PublicBooking {
  event: BookedEventSummary | null;
}

interface BookingRequest {
  userId: string;
  eventId: string;
  tickets: number;
}

/**
 * Takes the seats and records the booking in one transaction: both happen or neither does.
 * The seats are taken by a single conditional update ("only if the event has not started
 * and enough seats are left"), so simultaneous requests can never oversell or go negative.
 */
export function bookTickets({ userId, eventId, tickets }: BookingRequest): Promise<PublicBooking> {
  return runInTransaction(async (session) => {
    const now = new Date();
    const event = await EventModel.findOneAndUpdate(
      { _id: eventId, dateTime: { $gt: now }, seatsAvailable: { $gte: tickets } },
      { $inc: { seatsAvailable: -tickets } },
      { session },
    );
    if (!event) throw await whyNotBookable(eventId, now, session);

    const [booking] = await BookingModel.create(
      [
        {
          user: userId,
          event: eventId,
          tickets,
          totalPriceInMinorUnits: event.ticketPriceInMinorUnits * tickets,
          status: 'confirmed',
          bookedAt: now,
        },
      ],
      { session },
    );
    return toPublicBooking(booking);
  });
}

/**
 * The user's bookings, confirmed and cancelled, newest first, each with its event's current
 * details. The event can only be missing if it was removed outside the API, since events
 * with bookings cannot be deleted; the booking is then still listed, with event: null.
 */
export async function findBookingsOfUser(userId: string): Promise<BookingWithEvent[]> {
  const bookings = await BookingModel.find({ user: userId }).sort({ bookedAt: -1, _id: -1 });
  const events = await EventModel.find(
    { _id: { $in: bookings.map((booking) => booking.event) } },
    { code: 1, name: 1, venue: 1, category: 1, dateTime: 1 },
  );
  const summaries = new Map(
    events.map((event) => [
      event.id,
      {
        id: event.id,
        code: event.code,
        name: event.name,
        venue: event.venue,
        category: event.category,
        dateTime: event.dateTime.toISOString(),
      },
    ]),
  );

  return bookings.map((booking) => ({
    ...toPublicBooking(booking),
    event: summaries.get(booking.event.toString()) ?? null,
  }));
}

/**
 * Cancels one of the user's confirmed bookings before its event starts, in one transaction:
 * the status change and the returned seats happen together or not at all. The status only
 * changes from "confirmed", so of several simultaneous cancellations exactly one succeeds
 * and the seats are returned once. Another user's booking is reported as not found.
 */
export function cancelBooking({
  userId,
  bookingId,
}: {
  userId: string;
  bookingId: string;
}): Promise<PublicBooking> {
  return runInTransaction(async (session) => {
    const now = new Date();
    const booking = await BookingModel.findOneAndUpdate(
      { _id: bookingId, user: userId, status: 'confirmed' },
      { $set: { status: 'cancelled', cancelledAt: now } },
      { session, returnDocument: 'after' },
    );
    if (!booking) throw await whyNotCancellable(bookingId, userId, session);

    // Throwing here aborts the transaction, which also undoes the status change above.
    const event = await EventModel.findOneAndUpdate(
      { _id: booking.event, dateTime: { $gt: now } },
      { $inc: { seatsAvailable: booking.tickets } },
      { session },
    );
    if (!event) throw eventAlreadyStarted();

    return toPublicBooking(booking);
  });
}

async function whyNotCancellable(bookingId: string, userId: string, session: ClientSession) {
  const booking = await BookingModel.exists({ _id: bookingId, user: userId }).session(session);
  if (!booking) return new NotFoundError('BOOKING_NOT_FOUND', 'No such booking was found');
  return new ConflictError('BOOKING_ALREADY_CANCELLED', 'This booking is already cancelled');
}

const eventAlreadyStarted = () =>
  new ConflictError('EVENT_ALREADY_STARTED', 'This event has already started');

/** Explains why the conditional seat update matched nothing, as of the same moment. */
async function whyNotBookable(eventId: string, now: Date, session: ClientSession) {
  const event = await EventModel.findById(eventId, { dateTime: 1 }, { session });
  if (!event) return eventNotFound(eventId);
  if (event.dateTime <= now) return eventAlreadyStarted();
  return new ConflictError('NOT_ENOUGH_SEATS', 'Not enough seats are available for this booking');
}

function toPublicBooking(booking: {
  id: string;
  user: { toString(): string };
  event: { toString(): string };
  tickets: number;
  totalPriceInMinorUnits: number;
  status: string;
  bookedAt: Date;
  cancelledAt?: Date | null;
}): PublicBooking {
  return {
    id: booking.id,
    userId: booking.user.toString(),
    eventId: booking.event.toString(),
    tickets: booking.tickets,
    totalPrice: fromMinorUnits(booking.totalPriceInMinorUnits),
    status: booking.status,
    bookedAt: booking.bookedAt.toISOString(),
    ...(booking.cancelledAt && { cancelledAt: booking.cancelledAt.toISOString() }),
  };
}
