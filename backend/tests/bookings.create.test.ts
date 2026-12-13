import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createDatabase } from '../src/database';

const TEST_JWT_SECRET = 'test-secret-for-bookings-create';
const FIXED_NOW = new Date('2026-12-15T12:00:00.000Z');

function makeToken(userId: number, role: 'USER' | 'ADMIN'): string {
  return jwt.sign({ userId, role }, TEST_JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '24h',
  });
}

describe('POST /api/events/:id/book (basic booking)', () => {
  let tempDir: string;
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;
  let userId: number;
  let secondUserId: number;
  let userToken: string;
  let secondUserToken: string;
  let eventId: number;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookings-create-'));
    db = createDatabase(path.join(tempDir, 'test.db'));
    app = createApp({
      db,
      jwtSecret: TEST_JWT_SECRET,
      now: () => FIXED_NOW,
    });

    const user1 = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Alice', 'alice@example.com', 'hash1', 'USER');
    userId = Number(user1.lastInsertRowid);
    userToken = makeToken(userId, 'USER');

    const user2 = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Bob', 'bob@example.com', 'hash2', 'USER');
    secondUserId = Number(user2.lastInsertRowid);
    secondUserToken = makeToken(secondUserId, 'USER');

    const event = db
      .prepare(
        `INSERT INTO events (
           event_code, name, venue, category, event_datetime, ticket_price, available_seats, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'EVT-BOOK-1',
        'Winter Concert',
        'Grand Hall',
        'Music',
        '2026-12-25T18:00:00.000Z',
        49900,
        10,
        '2026-12-10T10:00:00.000Z',
        '2026-12-10T10:00:00.000Z'
      );
    eventId = Number(event.lastInsertRowid);
  });

  afterEach(() => {
    if (db.open) {
      db.close();
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('books a single ticket, deducts inventory, and persists CONFIRMED booking', async () => {
    const response = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      success: true,
      data: {
        booking: {
          id: expect.any(Number),
          userId,
          eventId,
          tickets: 1,
          totalPrice: 49900,
          bookedAt: FIXED_NOW.toISOString(),
          status: 'CONFIRMED',
        },
      },
    });

    const eventRow = db
      .prepare('SELECT available_seats, updated_at FROM events WHERE id = ?')
      .get(eventId) as { available_seats: number; updated_at: string };
    expect(eventRow.available_seats).toBe(9);
    expect(eventRow.updated_at).toBe(FIXED_NOW.toISOString());

    const bookingRow = db
      .prepare('SELECT user_id, event_id, tickets, total_price, booked_at, status FROM bookings WHERE id = ?')
      .get(response.body.data.booking.id) as {
      user_id: number;
      event_id: number;
      tickets: number;
      total_price: number;
      booked_at: string;
      status: string;
    };
    expect(bookingRow).toEqual({
      user_id: userId,
      event_id: eventId,
      tickets: 1,
      total_price: 49900,
      booked_at: FIXED_NOW.toISOString(),
      status: 'CONFIRMED',
    });
  });

  it('books multiple tickets with server-calculated totalPrice and associates authenticated user', async () => {
    const response = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${secondUserToken}`)
      .send({ tickets: 3 });

    expect(response.status).toBe(201);
    expect(response.body.data.booking).toMatchObject({
      userId: secondUserId,
      eventId,
      tickets: 3,
      totalPrice: 149700,
      bookedAt: FIXED_NOW.toISOString(),
      status: 'CONFIRMED',
    });

    const eventRow = db
      .prepare('SELECT available_seats FROM events WHERE id = ?')
      .get(eventId) as { available_seats: number };
    expect(eventRow.available_seats).toBe(7);
  });

  it('allows booking all remaining seats leaving availableSeats at zero', async () => {
    const response = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 10 });

    expect(response.status).toBe(201);
    expect(response.body.data.booking.tickets).toBe(10);
    expect(response.body.data.booking.totalPrice).toBe(499000);

    const eventRow = db
      .prepare('SELECT available_seats FROM events WHERE id = ?')
      .get(eventId) as { available_seats: number };
    expect(eventRow.available_seats).toBe(0);
  });
});
