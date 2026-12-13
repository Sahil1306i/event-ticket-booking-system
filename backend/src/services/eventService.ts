import type Database from 'better-sqlite3';
import { runImmediateTransaction } from '../database';
import { ConflictError, NotFoundError, ValidationError } from '../models/errors';
import type { Event } from '../models/event';
import type { EventRepository } from '../repositories/eventRepository';
import type { EventBodyInput, EventSearchQueryInput } from '../validators/eventValidator';

export class EventService {
  constructor(
    private readonly eventRepository: EventRepository,
    private readonly now: () => Date = () => new Date(),
    private readonly db?: Database.Database
  ) {}

  createEvent(input: EventBodyInput): Event {
    const existing = this.eventRepository.findByEventCode(input.eventCode);
    if (existing) {
      throw new ConflictError('Event code already exists');
    }

    return this.eventRepository.create(input);
  }

  listUpcomingEvents(): Event[] {
    return this.eventRepository.findUpcoming(this.currentIsoTimestamp());
  }

  searchEvents(query: EventSearchQueryInput): Event[] {
    return this.eventRepository.search({
      ...query,
      nowIso: this.currentIsoTimestamp(),
    });
  }

  updateEvent(id: number, input: EventBodyInput): Event {
    const execute = (): Event => {
      const existing = this.eventRepository.findById(id);
      if (!existing) {
        throw new NotFoundError('Event not found');
      }

      const existingByCode = this.eventRepository.findByEventCode(input.eventCode);
      if (existingByCode && existingByCode.id !== id) {
        throw new ConflictError('Event code already exists');
      }

      if (this.eventRepository.hasBookings(id)) {
        if (input.eventDatetime !== existing.eventDatetime) {
          throw new ConflictError('Cannot change event date and time when bookings exist');
        }
        if (input.availableSeats !== existing.availableSeats) {
          throw new ConflictError('Cannot directly replace available seats when bookings exist');
        }
      }

      return this.eventRepository.update(id, {
        ...input,
        updatedAt: this.currentIsoTimestamp(),
      });
    };

    return this.db ? runImmediateTransaction(this.db, execute) : execute();
  }

  deleteEvent(id: number): void {
    const execute = (): void => {
      const existing = this.eventRepository.findById(id);
      if (!existing) {
        throw new NotFoundError('Event not found');
      }

      if (this.eventRepository.hasBookings(id)) {
        throw new ConflictError('Cannot delete event with existing bookings');
      }

      this.eventRepository.delete(id);
    };

    if (this.db) {
      runImmediateTransaction(this.db, execute);
      return;
    }
    execute();
  }

  addSeats(id: number, seats: number): Event {
    const execute = (): Event => {
      const existing = this.eventRepository.findById(id);
      if (!existing) {
        throw new NotFoundError('Event not found');
      }

      const confirmedTickets = this.eventRepository.getConfirmedTicketsCount(id);
      const maxAllowedExisting = Number.MAX_SAFE_INTEGER - seats - confirmedTickets;
      if (maxAllowedExisting < 0 || existing.availableSeats > maxAllowedExisting) {
        throw new ValidationError('Seat count exceeds safe integer limit');
      }

      const incremented = this.eventRepository.addSeats(
        id,
        seats,
        this.currentIsoTimestamp(),
        maxAllowedExisting
      );
      if (!incremented) {
        throw new ValidationError('Seat count exceeds safe integer limit');
      }

      const updated = this.eventRepository.findById(id);
      if (!updated) {
        throw new Error('Failed to retrieve updated event');
      }

      return updated;
    };

    return this.db ? runImmediateTransaction(this.db, execute) : execute();
  }

  protected currentIsoTimestamp(): string {
    return this.now().toISOString();
  }
}
