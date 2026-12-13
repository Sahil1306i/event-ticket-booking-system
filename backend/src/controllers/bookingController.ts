import type { NextFunction, Request, Response } from 'express';
import { UnauthorizedError } from '../models/errors';
import type { BookingService } from '../services/bookingService';
import { bookEventSchema, bookingIdParamSchema } from '../validators/bookingValidator';
import { eventIdParamSchema } from '../validators/eventValidator';

export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  book = (req: Request, res: Response, next: NextFunction): void => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const eventId = eventIdParamSchema.parse(req.params.id);
      const { tickets } = bookEventSchema.parse(req.body);
      const booking = this.bookingService.bookEvent(req.user.id, eventId, tickets);

      res.status(201).json({
        success: true,
        data: { booking },
      });
    } catch (error) {
      next(error);
    }
  };

  getMyBookings = (req: Request, res: Response, next: NextFunction): void => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const bookings = this.bookingService.getUserBookings(req.user.id);

      res.status(200).json({
        success: true,
        data: { bookings },
      });
    } catch (error) {
      next(error);
    }
  };

  cancel = (req: Request, res: Response, next: NextFunction): void => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const bookingId = bookingIdParamSchema.parse(req.params.id);
      const booking = this.bookingService.cancelBooking(req.user.id, bookingId);

      res.status(200).json({
        success: true,
        data: { booking },
      });
    } catch (error) {
      next(error);
    }
  };
}
