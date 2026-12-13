import type Database from 'better-sqlite3';
import { ConflictError } from '../models/errors';
import type { CreateEventInput, Event } from '../models/event';

interface EventRow {
  id: number;
  event_code: string;
  name: string;
  venue: string;
  category: string;
  event_datetime: string;
  ticket_price: number;
  available_seats: number;
  created_at: string;
  updated_at: string;
}

function mapEventRow(row: EventRow): Event {
  return {
    id: row.id,
    eventCode: row.event_code,
    name: row.name,
    venue: row.venue,
    category: row.category,
    eventDatetime: row.event_datetime,
    ticketPrice: row.ticket_price,
    availableSeats: row.available_seats,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'SQLITE_CONSTRAINT_UNIQUE'
  );
}

export class EventRepository {
  constructor(private readonly db: Database.Database) {}

  create(input: CreateEventInput): Event {
    try {
      const result = this.db
        .prepare(
          `INSERT INTO events (
             event_code, name, venue, category, event_datetime, ticket_price, available_seats
           ) VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.eventCode,
          input.name,
          input.venue,
          input.category,
          input.eventDatetime,
          input.ticketPrice,
          input.availableSeats
        );

      const created = this.findById(Number(result.lastInsertRowid));
      if (!created) {
        throw new Error('Failed to retrieve newly created event');
      }

      return created;
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictError('Event code already exists');
      }
      throw error;
    }
  }

  findById(id: number): Event | null {
    const row = this.db
      .prepare(
        `SELECT id, event_code, name, venue, category, event_datetime,
                ticket_price, available_seats, created_at, updated_at
         FROM events
         WHERE id = ?`
      )
      .get(id) as EventRow | undefined;

    return row ? mapEventRow(row) : null;
  }

  findByEventCode(eventCode: string): Event | null {
    const row = this.db
      .prepare(
        `SELECT id, event_code, name, venue, category, event_datetime,
                ticket_price, available_seats, created_at, updated_at
         FROM events
         WHERE event_code = ?`
      )
      .get(eventCode) as EventRow | undefined;

    return row ? mapEventRow(row) : null;
  }

  findUpcoming(nowIso: string): Event[] {
    const rows = this.db
      .prepare(
        `SELECT id, event_code, name, venue, category, event_datetime,
                ticket_price, available_seats, created_at, updated_at
         FROM events
         WHERE event_datetime > ?
         ORDER BY event_datetime ASC, id ASC`
      )
      .all(nowIso) as EventRow[];

    return rows.map(mapEventRow);
  }
}
