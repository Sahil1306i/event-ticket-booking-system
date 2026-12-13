import { Router, type RequestHandler } from 'express';
import type { BookingController } from '../controllers/bookingController';
import type { EventController } from '../controllers/eventController';

export function createEventRoutes(
  eventController: EventController,
  bookingController: BookingController,
  authenticate: RequestHandler,
  authorizeAdmin: RequestHandler
): Router {
  const router = Router();

  router.get('/', authenticate, eventController.listUpcoming);
  router.get('/search', authenticate, eventController.search);
  router.post('/', authenticate, authorizeAdmin, eventController.create);
  router.put('/:id', authenticate, authorizeAdmin, eventController.update);
  router.delete('/:id', authenticate, authorizeAdmin, eventController.delete);
  router.post('/:id/add-seats', authenticate, authorizeAdmin, eventController.addSeats);
  router.post('/:id/book', authenticate, bookingController.book);

  return router;
}
