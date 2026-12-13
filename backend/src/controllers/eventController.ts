import type { NextFunction, Request, Response } from 'express';
import type { EventService } from '../services/eventService';
import { eventBodySchema, eventSearchQuerySchema } from '../validators/eventValidator';

export class EventController {
  constructor(private readonly eventService: EventService) {}

  create = (req: Request, res: Response, next: NextFunction): void => {
    try {
      const input = eventBodySchema.parse(req.body);
      const event = this.eventService.createEvent(input);

      res.status(201).json({
        success: true,
        data: { event },
      });
    } catch (error) {
      next(error);
    }
  };

  listUpcoming = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const events = this.eventService.listUpcomingEvents();

      res.status(200).json({
        success: true,
        data: { events },
      });
    } catch (error) {
      next(error);
    }
  };

  search = (req: Request, res: Response, next: NextFunction): void => {
    try {
      const query = eventSearchQuerySchema.parse(req.query);
      const events = this.eventService.searchEvents(query);

      res.status(200).json({
        success: true,
        data: { events },
      });
    } catch (error) {
      next(error);
    }
  };
}
