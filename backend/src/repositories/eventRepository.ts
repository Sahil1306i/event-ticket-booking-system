import type Database from 'better-sqlite3';
import { ConflictError } from '../models/errors';
import type {
  CreateEventInput,
  Event,
  EventSearchFilters,
  UpdateEventInput,
} from '../models/event';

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

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function isSqliteError(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === code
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
      if (isSqliteError(error, 'SQLITE_CONSTRAINT_UNIQUE')) {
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

  search(filters: EventSearchFilters): Event[] {
    const conditions: string[] = ['event_datetime > ?'];
    const params: Array<string | number> = [filters.nowIso];

    if (filters.name) {
      conditions.push("LOWER(name) LIKE LOWER(?) ESCAPE '\\'");
      params.push(`%${escapeLikePattern(filters.name)}%`);
    }

    if (filters.venue) {
      conditions.push("LOWER(venue) LIKE LOWER(?) ESCAPE '\\'");
      params.push(`%${escapeLikePattern(filters.venue)}%`);
    }

    if (filters.category) {
      conditions.push('LOWER(category) = LOWER(?)');
      params.push(filters.category);
    }

    if (filters.startDate) {
      conditions.push('event_datetime >= ?');
      params.push(filters.startDate);
    }

    if (filters.endDate) {
      conditions.push('event_datetime <= ?');
      params.push(filters.endDate);
    }

    if (filters.minPrice !== undefined) {
      conditions.push('ticket_price >= ?');
      params.push(filters.minPrice);
    }

    if (filters.maxPrice !== undefined) {
      conditions.push('ticket_price <= ?');
      params.push(filters.maxPrice);
    }

    const sql = `
      SELECT id, event_code, name, venue, category, event_datetime,
             ticket_price, available_seats, created_at, updated_at
      FROM events
      WHERE ${conditions.join(' AND ')}
      ORDER BY event_datetime ASC, id ASC
    `;

    const rows = this.db.prepare(sql).all(...params) as EventRow[];
    return rows.map(mapEventRow);
  }

  hasBookings(eventId: number): boolean {
    const row = this.db
      .prepare('SELECT 1 FROM bookings WHERE event_id = ? LIMIT 1')
      .get(eventId);
    return row !== undefined;
  }

  getConfirmedTicketsCount(eventId: number): number {
    const row = this.db
      .prepare(
        `SELECT COALESCE(SUM(tickets), 0) AS total
         FROM bookings
         WHERE event_id = ? AND status = 'CONFIRMED'`
      )
      .get(eventId) as { total: number };

    return row.total;
  }

  update(id: number, input: UpdateEventInput): Event {
    try {
      this.db
        .prepare(
          `UPDATE events
           SET event_code = ?,
               name = ?,
               venue = ?,
               category = ?,
               event_datetime = ?,
               ticket_price = ?,
               available_seats = ?,
               updated_at = ?
           WHERE id = ?`
        )
        .run(
          input.eventCode,
          input.name,
          input.venue,
          input.category,
          input.eventDatetime,
          input.ticketPrice,
          input.availableSeats,
          input.updatedAt,
          id
        );

      const updated = this.findById(id);
      if (!updated) {
        throw new Error('Failed to retrieve updated event');
      }

      return updated;
    } catch (error) {
      if (isSqliteError(error, 'SQLITE_CONSTRAINT_UNIQUE')) {
        throw new ConflictError('Event code already exists');
      }
      throw error;
    }
  }

  delete(id: number): boolean {
    try {
      const result = this.db.prepare('DELETE FROM events WHERE id = ?').run(id);
      return result.changes > 0;
    } catch (error) {
      if (isSqliteError(error, 'SQLITE_CONSTRAINT_FOREIGNKEY')) {
        throw new ConflictError('Cannot delete event with existing bookings');
      }
      throw error;
    }
  }

  deductSeats(eventId: number, tickets: number, nowIso: string): boolean {
    const result = this.db
      .prepare(
        `UPDATE events
         SET available_seats = available_seats - ?,
             updated_at = ?
         WHERE id = ?
           AND available_seats >= ?
           AND event_datetime > ?`
      )
      .run(tickets, nowIso, eventId, tickets, nowIso);

    return result.changes === 1;
  }

  addSeats(
    eventId: number,
    seats: number,
    updatedAt: string,
    maxAllowedExistingSeats: number
  ): boolean {
    const result = this.db
      .prepare(
        `UPDATE events
         SET available_seats = available_seats + ?,
             updated_at = ?
         WHERE id = ?
           AND available_seats <= ?`
      )
      .run(seats, updatedAt, eventId, maxAllowedExistingSeats);

    return result.changes === 1;
  }
}
