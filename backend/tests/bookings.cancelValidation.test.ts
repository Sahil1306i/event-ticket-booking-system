import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createDatabase } from '../src/database';

const TEST_JWT_SECRET = 'test-secret-for-bookings-cancel-validation';
const FIXED_NOW = new Date('2026-12-15T12:00:00.000Z');

function makeToken(userId: number, role: 'USER' | 'ADMIN'): string {
  return jwt.sign({ userId, role }, TEST_JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '24h',
  });
}

describe('POST /api/bookings/:id/cancel (validation and edge cases)', () => {
  let tempDir: string;
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;
  let aliceId: number;
  let bobId: number;
  let adminId: number;
  let aliceToken: string;
  let bobToken: string;
  let adminToken: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookings-cancel-val-'));
    db = createDatabase(path.join(tempDir, 'test.db'));
    app = createApp({
      db,
      jwtSecret: TEST_JWT_SECRET,
      now: () => FIXED_NOW,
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

    const admin = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Admin', 'admin@example.com', 'hash3', 'ADMIN');
    adminId = Number(admin.lastInsertRowid);
    adminToken = makeToken(adminId, 'ADMIN');
  });

  afterEach(() => {
    if (db.open) {
      db.close();
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function insertEvent(eventDatetime: string, availableSeats = 10): number {
    const res = db
      .prepare(
        `INSERT INTO events (event_code, name, venue, category, event_datetime, ticket_price, available_seats)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `EVT-VAL-${Date.now()}-${Math.random()}`,
        'Test Event',
        'Main Hall',
        'Music',
        eventDatetime,
        50000,
        availableSeats
      );
    return Number(res.lastInsertRowid);
  }

  function insertBooking(
    userId: number,
    eventId: number,
    tickets: number,
    status: 'CONFIRMED' | 'CANCELLED' = 'CONFIRMED'
  ): number {
    const res = db
      .prepare(
        `INSERT INTO bookings (user_id, event_id, tickets, total_price, booked_at, status)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(userId, eventId, tickets, tickets * 50000, '2026-12-10T10:00:00.000Z', status);
    return Number(res.lastInsertRowid);
  }

  function getBookingStatus(bookingId: number): string {
    const row = db.prepare('SELECT status FROM bookings WHERE id = ?').get(bookingId) as {
      status: string;
    };
    return row.status;
  }

  function getAvailableSeats(eventId: number): number {
    const row = db.prepare('SELECT available_seats FROM events WHERE id = ?').get(eventId) as {
      available_seats: number;
    };
    return row.available_seats;
  }

  it('rejects unauthenticated cancellation requests with HTTP 401', async () => {
    const eventId = insertEvent('2026-12-25T18:00:00.000Z', 10);
    const bookingId = insertBooking(aliceId, eventId, 2);

    const response = await request(app).post(`/api/bookings/${bookingId}/cancel`);

    expect(response.status).toBe(401);
    expect(getBookingStatus(bookingId)).toBe('CONFIRMED');
    expect(getAvailableSeats(eventId)).toBe(10);
  });

  it('rejects invalid booking IDs with HTTP 400', async () => {
    for (const badId of ['abc', '0', '-5']) {
      const response = await request(app)
        .post(`/api/bookings/${badId}/cancel`)
        .set('Authorization', `Bearer ${aliceToken}`);

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    }
  });

  it('rejects nonexistent bookings with HTTP 404', async () => {
    const response = await request(app)
      .post('/api/bookings/99999/cancel')
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
  });

  it('rejects cancellation by another user with HTTP 403 without modifying records', async () => {
    const eventId = insertEvent('2026-12-25T18:00:00.000Z', 10);
    const bookingId = insertBooking(aliceId, eventId, 2);

    const response = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${bobToken}`);

    expect(response.status).toBe(403);
    expect(response.body.success).toBe(false);
    expect(getBookingStatus(bookingId)).toBe('CONFIRMED');
    expect(getAvailableSeats(eventId)).toBe(10);
  });

  it('rejects cancellation by an administrator who does not own the booking with HTTP 403', async () => {
    const eventId = insertEvent('2026-12-25T18:00:00.000Z', 10);
    const bookingId = insertBooking(aliceId, eventId, 2);

    const response = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(response.status).toBe(403);
    expect(response.body.success).toBe(false);
    expect(getBookingStatus(bookingId)).toBe('CONFIRMED');
    expect(getAvailableSeats(eventId)).toBe(10);
  });

  it('rejects already-cancelled bookings with HTTP 409 without double-restoring seats', async () => {
    const eventId = insertEvent('2026-12-25T18:00:00.000Z', 10);
    const bookingId = insertBooking(aliceId, eventId, 2, 'CANCELLED');

    const response = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(response.status).toBe(409);
    expect(response.body.success).toBe(false);
    expect(getBookingStatus(bookingId)).toBe('CANCELLED');
    expect(getAvailableSeats(eventId)).toBe(10);
  });

  it('rejects cancellation after the event has started with HTTP 409', async () => {
    const eventId = insertEvent('2026-12-15T11:59:59.000Z', 10);
    const bookingId = insertBooking(aliceId, eventId, 2);

    const response = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(response.status).toBe(409);
    expect(response.body.success).toBe(false);
    expect(getBookingStatus(bookingId)).toBe('CONFIRMED');
    expect(getAvailableSeats(eventId)).toBe(10);
  });

  it('rejects cancellation when the event starts exactly at the current time with HTTP 409', async () => {
    const eventId = insertEvent(FIXED_NOW.toISOString(), 10);
    const bookingId = insertBooking(aliceId, eventId, 2);

    const response = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(response.status).toBe(409);
    expect(response.body.success).toBe(false);
    expect(getBookingStatus(bookingId)).toBe('CONFIRMED');
    expect(getAvailableSeats(eventId)).toBe(10);
  });
});
