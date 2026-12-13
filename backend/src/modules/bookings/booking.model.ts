import { model, Schema } from 'mongoose';
import { wholeNumber } from '../../db/validators';

export const BOOKING_STATUSES = ['confirmed', 'cancelled'] as const;

const bookingSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    event: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    tickets: { type: Number, required: true, min: 1, validate: wholeNumber },
    // Ticket price at booking time x tickets, so later price changes never alter it.
    totalPriceInMinorUnits: { type: Number, required: true, min: 0, validate: wholeNumber },
    status: { type: String, enum: BOOKING_STATUSES, required: true, default: 'confirmed' },
    bookedAt: { type: Date, required: true },
  },
  { timestamps: true },
);

// Deleting an event checks for its confirmed bookings.
bookingSchema.index({ event: 1, status: 1 });

export const BookingModel = model('Booking', bookingSchema);
