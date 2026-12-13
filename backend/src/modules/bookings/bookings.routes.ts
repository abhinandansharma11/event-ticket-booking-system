import { Router } from 'express';
import { idParamsSchema } from '../../http/schema-fields';
import { validate } from '../../http/validate';
import { authenticate, getAuthenticatedUser } from '../auth/auth.middleware';
import type { AuthSettings } from '../auth/auth.settings';
import { cancelBooking, findBookingsOfUser } from './bookings.service';

export function createBookingsRouter(settings: AuthSettings): Router {
  const router = Router();

  // Every booking endpoint acts on the logged-in user's own bookings.
  router.use(authenticate(settings));

  router.get('/me', async (_req, res) => {
    res.json({ bookings: await findBookingsOfUser(getAuthenticatedUser(res).id) });
  });

  router.post('/:id/cancel', async (req, res) => {
    const { id } = validate(idParamsSchema, req.params);
    const booking = await cancelBooking({ userId: getAuthenticatedUser(res).id, bookingId: id });
    res.json({ booking });
  });

  return router;
}
