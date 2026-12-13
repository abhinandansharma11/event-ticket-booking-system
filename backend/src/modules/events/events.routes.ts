import { Router } from 'express';
import { idParamsSchema } from '../../http/schema-fields';
import { validate } from '../../http/validate';
import { authenticate, getAuthenticatedUser, requireRole } from '../auth/auth.middleware';
import type { AuthSettings } from '../auth/auth.settings';
import { bookTicketsSchema } from '../bookings/booking.schemas';
import { bookTickets } from '../bookings/bookings.service';
import {
  addSeatsSchema,
  createEventSchema,
  searchEventsSchema,
  updateEventSchema,
} from './event.schemas';
import {
  addSeats,
  createEvent,
  deleteEvent,
  findUpcomingEvents,
  updateEvent,
} from './events.service';

export function createEventsRouter(settings: AuthSettings): Router {
  const router = Router();

  // Every event endpoint requires a logged-in user, as the assignment specifies.
  router.use(authenticate(settings));

  router.get('/', async (_req, res) => {
    res.json({ events: await findUpcomingEvents() });
  });

  router.get('/search', async (req, res) => {
    res.json({ events: await findUpcomingEvents(validate(searchEventsSchema, req.query)) });
  });

  router.post('/', requireRole('admin'), async (req, res) => {
    const event = await createEvent(validate(createEventSchema, req.body));
    res.status(201).json({ event });
  });

  router.put('/:id', requireRole('admin'), async (req, res) => {
    const { id } = validate(idParamsSchema, req.params);
    const event = await updateEvent(id, validate(updateEventSchema, req.body));
    res.json({ event });
  });

  router.delete('/:id', requireRole('admin'), async (req, res) => {
    const { id } = validate(idParamsSchema, req.params);
    await deleteEvent(id);
    res.status(204).end();
  });

  router.post('/:id/book', async (req, res) => {
    const { id } = validate(idParamsSchema, req.params);
    const { tickets } = validate(bookTicketsSchema, req.body);
    const booking = await bookTickets({
      userId: getAuthenticatedUser(res).id,
      eventId: id,
      tickets,
    });
    res.status(201).json({ booking });
  });

  router.post('/:id/add-seats', requireRole('admin'), async (req, res) => {
    const { id } = validate(idParamsSchema, req.params);
    const { seats } = validate(addSeatsSchema, req.body);
    res.json({ event: await addSeats(id, seats) });
  });

  return router;
}
