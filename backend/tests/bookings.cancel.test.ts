import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createDatabase } from '../src/database';

const TEST_JWT_SECRET = 'test-secret-for-bookings-cancel';

function makeToken(userId: number, role: 'USER' | 'ADMIN'): string {
  return jwt.sign({ userId, role }, TEST_JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '24h',
  });
}

describe('POST /api/bookings/:id/cancel (successful cancellation)', () => {
  let tempDir: string;
  let db: Database.Database;
  let currentNow: Date;
  let app: ReturnType<typeof createApp>;
  let aliceId: number;
  let bobId: number;
  let aliceToken: string;
  let bobToken: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookings-cancel-'));
    db = createDatabase(path.join(tempDir, 'test.db'));
    currentNow = new Date('2026-12-15T12:00:00.000Z');
    app = createApp({
      db,
      jwtSecret: TEST_JWT_SECRET,
      now: () => currentNow,
    });

    const alice = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Alice', 'alice@example.com', 'hash1', 'USER');
    aliceId = Number(alice.lastInsertRowid);
    aliceToken = makeToken(aliceId, 'USER');

    const bob = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Bob', 'bob@example.com', 'hash2', 'USER');
    bobId = Number(bob.lastInsertRowid);
    bobToken = makeToken(bobId, 'USER');
  });

  afterEach(() => {
    if (db.open) {
      db.close();
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function insertEvent(availableSeats = 5): number {
    const res = db
      .prepare(
        `INSERT INTO events (
           event_code, name, venue, category, event_datetime, ticket_price, available_seats, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `EVT-CANCEL-${Date.now()}-${Math.random()}`,
        'Upcoming Concert',
        'Main Hall',
        'Music',
        '2026-12-25T18:00:00.000Z',
        50000,
        availableSeats,
        '2026-12-10T10:00:00.000Z',
        '2026-12-10T10:00:00.000Z'
      );
    return Number(res.lastInsertRowid);
  }

  it('cancels an upcoming booking, restores seats, updates updated_at, and preserves booking record and price', async () => {
    const eventId = insertEvent(5);

    const bookRes = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ tickets: 3 });

    expect(bookRes.status).toBe(201);
    const bookingId = bookRes.body.data.booking.id as number;
    const bookedAt = bookRes.body.data.booking.bookedAt as string;

    // Even if ticket_price changes before cancel, original booking totalPrice stays preserved
    db.prepare('UPDATE events SET ticket_price = ? WHERE id = ?').run(90000, eventId);

    currentNow = new Date('2026-12-16T09:00:00.000Z');

    const cancelRes = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body).toEqual({
      success: true,
      data: {
        booking: {
          id: bookingId,
          userId: aliceId,
          eventId,
          tickets: 3,
          totalPrice: 150000,
          bookedAt,
          status: 'CANCELLED',
        },
      },
    });

    const eventRow = db
      .prepare('SELECT available_seats, updated_at FROM events WHERE id = ?')
      .get(eventId) as { available_seats: number; updated_at: string };
    expect(eventRow.available_seats).toBe(5);
    expect(eventRow.updated_at).toBe('2026-12-16T09:00:00.000Z');

    const bookingRow = db
      .prepare('SELECT id, user_id, event_id, tickets, total_price, booked_at, status FROM bookings WHERE id = ?')
      .get(bookingId) as {
      id: number;
      user_id: number;
      event_id: number;
      tickets: number;
      total_price: number;
      booked_at: string;
      status: string;
    };
    expect(bookingRow).toEqual({
      id: bookingId,
      user_id: aliceId,
      event_id: eventId,
      tickets: 3,
      total_price: 150000,
      booked_at: bookedAt,
      status: 'CANCELLED',
    });
  });

  it('allows another user to book seats freed by a cancellation', async () => {
    const eventId = insertEvent(2);

    const aliceBook = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ tickets: 2 });
    expect(aliceBook.status).toBe(201);

    const bobBlocked = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ tickets: 2 });
    expect(bobBlocked.status).toBe(409);

    const aliceCancel = await request(app)
      .post(`/api/bookings/${aliceBook.body.data.booking.id}/cancel`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(aliceCancel.status).toBe(200);

    const bobBook = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ tickets: 2 });
    expect(bobBook.status).toBe(201);
    expect(bobBook.body.data.booking.userId).toBe(bobId);
    expect(bobBook.body.data.booking.status).toBe('CONFIRMED');
  });
});
