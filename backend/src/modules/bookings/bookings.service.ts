import type { ClientSession } from 'mongoose';
import { runInTransaction } from '../../db/transaction';
import { ConflictError } from '../../errors/app-error';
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

/** Explains why the conditional seat update matched nothing, as of the same moment. */
async function whyNotBookable(eventId: string, now: Date, session: ClientSession) {
  const event = await EventModel.findById(eventId, { dateTime: 1 }, { session });
  if (!event) return eventNotFound(eventId);
  if (event.dateTime <= now) {
    return new ConflictError('EVENT_ALREADY_STARTED', 'This event has already started');
  }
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
}): PublicBooking {
  return {
    id: booking.id,
    userId: booking.user.toString(),
    eventId: booking.event.toString(),
    tickets: booking.tickets,
    totalPrice: fromMinorUnits(booking.totalPriceInMinorUnits),
    status: booking.status,
    bookedAt: booking.bookedAt.toISOString(),
  };
}
