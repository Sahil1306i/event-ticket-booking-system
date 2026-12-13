import type Database from 'better-sqlite3';
import type {
  Booking,
  BookingStatus,
  BookingWithEvent,
  CreateBookingInput,
} from '../models/booking';

interface BookingRow {
  id: number;
  user_id: number;
  event_id: number;
  tickets: number;
  total_price: number;
  booked_at: string;
  status: BookingStatus;
}

interface BookingWithEventRow extends BookingRow {
  event_code: string;
  event_name: string;
  event_venue: string;
  event_category: string;
  event_datetime: string;
}

function mapBookingRow(row: BookingRow): Booking {
  return {
    id: row.id,
    userId: row.user_id,
    eventId: row.event_id,
    tickets: row.tickets,
    totalPrice: row.total_price,
    bookedAt: row.booked_at,
    status: row.status,
  };
}

export class BookingRepository {
  constructor(private readonly db: Database.Database) {}

  create(input: CreateBookingInput): Booking {
    const result = this.db
      .prepare(
        `INSERT INTO bookings (user_id, event_id, tickets, total_price, booked_at, status)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.userId,
        input.eventId,
        input.tickets,
        input.totalPrice,
        input.bookedAt,
        input.status
      );

    const created = this.findById(Number(result.lastInsertRowid));
    if (!created) {
      throw new Error('Failed to retrieve newly created booking');
    }

    return created;
  }

  findById(id: number): Booking | null {
    const row = this.db
      .prepare(
        `SELECT id, user_id, event_id, tickets, total_price, booked_at, status
         FROM bookings
         WHERE id = ?`
      )
      .get(id) as BookingRow | undefined;

    return row ? mapBookingRow(row) : null;
  }

  findByUserIdWithEvent(userId: number): BookingWithEvent[] {
    const rows = this.db
      .prepare(
        `SELECT b.id, b.user_id, b.event_id, b.tickets, b.total_price, b.booked_at, b.status,
                e.event_code, e.name AS event_name, e.venue AS event_venue,
                e.category AS event_category, e.event_datetime
         FROM bookings b
         INNER JOIN events e ON e.id = b.event_id
         WHERE b.user_id = ?
         ORDER BY b.booked_at DESC, b.id DESC`
      )
      .all(userId) as BookingWithEventRow[];

    return rows.map((row) => ({
      ...mapBookingRow(row),
      event: {
        eventCode: row.event_code,
        name: row.event_name,
        venue: row.event_venue,
        category: row.event_category,
        eventDatetime: row.event_datetime,
      },
    }));
  }

  markCancelled(bookingId: number, userId: number): boolean {
    const result = this.db
      .prepare(
        `UPDATE bookings
         SET status = 'CANCELLED'
         WHERE id = ?
           AND user_id = ?
           AND status = 'CONFIRMED'`
      )
      .run(bookingId, userId);

    return result.changes === 1;
  }
}
