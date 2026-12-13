import { Router, type RequestHandler } from 'express';
import type { BookingController } from '../controllers/bookingController';

export function createBookingRoutes(
  bookingController: BookingController,
  authenticate: RequestHandler
): Router {
  const router = Router();

  router.get('/me', authenticate, bookingController.getMyBookings);
  router.post('/:id/cancel', authenticate, bookingController.cancel);

  return router;
}
