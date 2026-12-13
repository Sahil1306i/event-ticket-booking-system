import type Database from 'better-sqlite3';
import { runImmediateTransaction } from '../database';
import type { Booking, BookingHistoryItem } from '../models/booking';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../models/errors';
import type { BookingRepository } from '../repositories/bookingRepository';
import type { EventRepository } from '../repositories/eventRepository';

export class BookingService {
  constructor(
    private readonly db: Database.Database,
    private readonly eventRepository: EventRepository,
    private readonly bookingRepository: BookingRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  bookEvent(userId: number, eventId: number, tickets: number): Booking {
    return runImmediateTransaction(this.db, () => {
      const event = this.eventRepository.findById(eventId);
      if (!event) {
        throw new NotFoundError('Event not found');
      }

      const bookedAt = this.now().toISOString();
      if (event.eventDatetime <= bookedAt) {
        throw new ConflictError('Cannot book an event that has already started');
      }

      if (event.availableSeats < tickets) {
        throw new ConflictError('Insufficient available seats');
      }

      const totalPrice = event.ticketPrice * tickets;
      if (!Number.isSafeInteger(totalPrice)) {
        throw new ValidationError('Total price exceeds safe integer range');
      }

      const deducted = this.eventRepository.deductSeats(eventId, tickets, bookedAt);
      if (!deducted) {
        throw new ConflictError('Insufficient available seats');
      }

      return this.bookingRepository.create({
        userId,
        eventId,
        tickets,
        totalPrice,
        bookedAt,
        status: 'CONFIRMED',
      });
    });
  }

  getUserBookings(userId: number): BookingHistoryItem[] {
    const nowIso = this.now().toISOString();
    const bookings = this.bookingRepository.findByUserIdWithEvent(userId);

    return bookings.map((booking) => ({
      ...booking,
      canCancel: booking.status === 'CONFIRMED' && booking.event.eventDatetime > nowIso,
    }));
  }

  cancelBooking(userId: number, bookingId: number): Booking {
    return runImmediateTransaction(this.db, () => {
      const booking = this.bookingRepository.findById(bookingId);
      if (!booking) {
        throw new NotFoundError('Booking not found');
      }

      if (booking.userId !== userId) {
        throw new ForbiddenError('You do not have permission to cancel this booking');
      }

      if (booking.status === 'CANCELLED') {
        throw new ConflictError('Booking is already cancelled');
      }

      const event = this.eventRepository.findById(booking.eventId);
      if (!event) {
        throw new NotFoundError('Event not found');
      }

      const cancelledAt = this.now().toISOString();
      if (event.eventDatetime <= cancelledAt) {
        throw new ConflictError('Cannot cancel booking after the event has started');
      }

      const marked = this.bookingRepository.markCancelled(bookingId, userId);
      if (!marked) {
        throw new ConflictError('Booking is already cancelled');
      }

      const maxAllowedExisting = Number.MAX_SAFE_INTEGER - booking.tickets;
      if (event.availableSeats > maxAllowedExisting) {
        throw new ValidationError('Restored seat count exceeds safe integer limit');
      }

      const restored = this.eventRepository.addSeats(
        booking.eventId,
        booking.tickets,
        cancelledAt,
        maxAllowedExisting
      );
      if (!restored) {
        throw new ValidationError('Restored seat count exceeds safe integer limit');
      }

      const updatedBooking = this.bookingRepository.findById(bookingId);
      if (!updatedBooking) {
        throw new Error('Failed to retrieve cancelled booking');
      }

      return updatedBooking;
    });
  }
}
