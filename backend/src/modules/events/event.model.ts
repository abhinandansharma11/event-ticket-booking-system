import { model, Schema } from 'mongoose';

const wholeNumber = { validator: Number.isInteger, message: '{PATH} must be a whole number' };

const eventSchema = new Schema(
  {
    // Unique regardless of case or surrounding spaces; the index is the real guarantee,
    // including against simultaneous requests.
    code: { type: String, required: true, unique: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    venue: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    dateTime: { type: Date, required: true },
    // Whole minor units (e.g. cents) so that booking totals are exact; see money.ts.
    ticketPriceInMinorUnits: { type: Number, required: true, min: 0, validate: wholeNumber },
    seatsAvailable: { type: Number, required: true, min: 0, validate: wholeNumber },
  },
  { timestamps: true },
);

// Listing and search filter on "starts after now" and sort by start time.
eventSchema.index({ dateTime: 1 });

export const EventModel = model('Event', eventSchema);
