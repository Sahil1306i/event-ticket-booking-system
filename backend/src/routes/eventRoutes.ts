import { Router, type RequestHandler } from 'express';
import type { EventController } from '../controllers/eventController';

export function createEventRoutes(
  eventController: EventController,
  authenticate: RequestHandler,
  authorizeAdmin: RequestHandler
): Router {
  const router = Router();

  router.get('/', authenticate, eventController.listUpcoming);
  router.post('/', authenticate, authorizeAdmin, eventController.create);

  return router;
}
