import { Router } from 'express';
import { validate } from '../../http/validate';
import { authenticate, requireRole } from '../auth/auth.middleware';
import type { AuthSettings } from '../auth/auth.settings';
import { createEventSchema } from './event.schemas';
import { createEvent } from './events.service';

export function createEventsRouter(settings: AuthSettings): Router {
  const router = Router();

  // Every event endpoint requires a logged-in user, as the assignment specifies.
  router.use(authenticate(settings));

  router.post('/', requireRole('admin'), async (req, res) => {
    const event = await createEvent(validate(createEventSchema, req.body));
    res.status(201).json({ event });
  });

  return router;
}
