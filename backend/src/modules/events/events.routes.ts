import { Router } from 'express';
import { validate } from '../../http/validate';
import { authenticate, requireRole } from '../auth/auth.middleware';
import type { AuthSettings } from '../auth/auth.settings';
import {
  createEventSchema,
  eventIdParamsSchema,
  searchEventsSchema,
  updateEventSchema,
} from './event.schemas';
import { createEvent, deleteEvent, findUpcomingEvents, updateEvent } from './events.service';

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
    const { id } = validate(eventIdParamsSchema, req.params);
    const event = await updateEvent(id, validate(updateEventSchema, req.body));
    res.json({ event });
  });

  router.delete('/:id', requireRole('admin'), async (req, res) => {
    const { id } = validate(eventIdParamsSchema, req.params);
    await deleteEvent(id);
    res.status(204).end();
  });

  return router;
}
