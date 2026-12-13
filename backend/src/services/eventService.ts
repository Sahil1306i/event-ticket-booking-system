import { ConflictError } from '../models/errors';
import type { Event } from '../models/event';
import type { EventRepository } from '../repositories/eventRepository';
import type { EventBodyInput, EventSearchQueryInput } from '../validators/eventValidator';

export class EventService {
  constructor(
    private readonly eventRepository: EventRepository,
    private readonly now: () => Date = () => new Date()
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

  protected currentIsoTimestamp(): string {
    return this.now().toISOString();
  }
}
