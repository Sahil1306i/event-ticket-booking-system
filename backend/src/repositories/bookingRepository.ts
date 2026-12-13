import type Database from 'better-sqlite3';
import type { Booking, BookingStatus, CreateBookingInput } from '../models/booking';

interface BookingRow {
  id: number;
  user_id: number;
  event_id: number;
  tickets: number;
  total_price: number;
  booked_at: string;
  status: BookingStatus;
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
}
