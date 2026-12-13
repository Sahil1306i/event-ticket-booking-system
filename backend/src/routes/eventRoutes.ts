import { Router, type RequestHandler } from 'express';
import type { EventController } from '../controllers/eventController';

export function createEventRoutes(
  eventController: EventController,
  authenticate: RequestHandler,
  authorizeAdmin: RequestHandler
): Router {
  const router = Router();

  router.get('/', authenticate, eventController.listUpcoming);
  router.get('/search', authenticate, eventController.search);
  router.post('/', authenticate, authorizeAdmin, eventController.create);
  router.put('/:id', authenticate, authorizeAdmin, eventController.update);
  router.delete('/:id', authenticate, authorizeAdmin, eventController.delete);

  return router;
}
