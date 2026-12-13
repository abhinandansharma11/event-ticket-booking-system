import { z } from 'zod';
import { wholeNumber } from '../../http/schema-fields';

/** POST /api/events/:id/book body. The user comes from the token, the price from the event. */
export const bookTicketsSchema = z.strictObject({
  tickets: wholeNumber().min(1, 'must be at least 1'),
});
