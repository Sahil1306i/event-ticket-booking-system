import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createDatabase } from '../src/database';

const TEST_JWT_SECRET = 'test-secret-for-bookings-validation';
const FIXED_NOW = new Date('2026-12-15T12:00:00.000Z');

function makeToken(userId: number, role: 'USER' | 'ADMIN'): string {
  return jwt.sign({ userId, role }, TEST_JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '24h',
  });
}

describe('POST /api/events/:id/book (validation and business rules)', () => {
  let tempDir: string;
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;
  let userToken: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookings-validation-'));
    db = createDatabase(path.join(tempDir, 'test.db'));
    app = createApp({
      db,
      jwtSecret: TEST_JWT_SECRET,
      now: () => FIXED_NOW,
    });

    const user = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Alice', 'alice@example.com', 'hash', 'USER');
    userToken = makeToken(Number(user.lastInsertRowid), 'USER');
  });

  afterEach(() => {
    if (db.open) {
      db.close();
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function insertEvent(overrides: {
    eventCode: string;
    eventDatetime?: string;
    ticketPrice?: number;
    availableSeats?: number;
  }): number {
    const res = db
      .prepare(
        `INSERT INTO events (event_code, name, venue, category, event_datetime, ticket_price, available_seats)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        overrides.eventCode,
        'Test Event',
        'Main Venue',
        'Music',
        overrides.eventDatetime ?? '2026-12-25T18:00:00.000Z',
        overrides.ticketPrice ?? 50000,
        overrides.availableSeats ?? 10
      );
    return Number(res.lastInsertRowid);
  }

  function bookingCount(): number {
    const row = db.prepare('SELECT COUNT(*) AS count FROM bookings').get() as { count: number };
    return row.count;
  }

  function availableSeatsFor(id: number): number {
    const row = db.prepare('SELECT available_seats FROM events WHERE id = ?').get(id) as {
      available_seats: number;
    };
    return row.available_seats;
  }

  it('rejects zero, negative, fractional, string, missing, and unsafe integer ticket counts without modifying inventory', async () => {
    const eventId = insertEvent({ eventCode: 'EVT-VAL-1', availableSeats: 10 });

    const invalidBodies = [
      { tickets: 0 },
      { tickets: -2 },
      { tickets: 1.5 },
      { tickets: '2' },
      {},
      { tickets: Number.MAX_SAFE_INTEGER + 1 },
    ];

    for (const body of invalidBodies) {
      const response = await request(app)
        .post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .send(body);

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    }

    expect(availableSeatsFor(eventId)).toBe(10);
    expect(bookingCount()).toBe(0);
  });

  it('rejects unexpected request fields such as userId with HTTP 400', async () => {
    const eventId = insertEvent({ eventCode: 'EVT-STRICT', availableSeats: 10 });

    const response = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1, userId: 999 });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(availableSeatsFor(eventId)).toBe(10);
    expect(bookingCount()).toBe(0);
  });

  it('rejects bookings where totalPrice calculation exceeds JavaScript safe integer range', async () => {
    const eventId = insertEvent({
      eventCode: 'EVT-OVERFLOW',
      ticketPrice: 5_000_000_000_000_000,
      availableSeats: 5,
    });

    const response = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 2 });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(availableSeatsFor(eventId)).toBe(5);
    expect(bookingCount()).toBe(0);
  });

  it('returns HTTP 404 for nonexistent events and HTTP 400 for invalid event IDs', async () => {
    const missing = await request(app)
      .post('/api/events/99999/book')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 });
    expect(missing.status).toBe(404);

    for (const badId of ['abc', '0', '-1']) {
      const bad = await request(app)
        .post(`/api/events/${badId}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ tickets: 1 });
      expect(bad.status).toBe(400);
    }

    expect(bookingCount()).toBe(0);
  });

  it('rejects unauthenticated booking requests with HTTP 401', async () => {
    const eventId = insertEvent({ eventCode: 'EVT-UNAUTH', availableSeats: 10 });

    const response = await request(app)
      .post(`/api/events/${eventId}/book`)
      .send({ tickets: 1 });

    expect(response.status).toBe(401);
    expect(availableSeatsFor(eventId)).toBe(10);
    expect(bookingCount()).toBe(0);
  });

  it('rejects sold-out events and insufficient seat requests with HTTP 409', async () => {
    const soldOutId = insertEvent({ eventCode: 'EVT-SOLDOUT', availableSeats: 0 });
    const soldOutRes = await request(app)
      .post(`/api/events/${soldOutId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 });

    expect(soldOutRes.status).toBe(409);
    expect(soldOutRes.body.success).toBe(false);
    expect(availableSeatsFor(soldOutId)).toBe(0);

    const limitedId = insertEvent({ eventCode: 'EVT-LIMITED', availableSeats: 2 });
    const insufficientRes = await request(app)
      .post(`/api/events/${limitedId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 3 });

    expect(insufficientRes.status).toBe(409);
    expect(insufficientRes.body.success).toBe(false);
    expect(availableSeatsFor(limitedId)).toBe(2);
    expect(bookingCount()).toBe(0);
  });

  it('rejects past events and events starting exactly at current time with HTTP 409', async () => {
    const pastId = insertEvent({
      eventCode: 'EVT-PAST',
      eventDatetime: '2026-12-15T11:59:59.000Z',
      availableSeats: 10,
    });
    const pastRes = await request(app)
      .post(`/api/events/${pastId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 });

    expect(pastRes.status).toBe(409);
    expect(pastRes.body.success).toBe(false);
    expect(availableSeatsFor(pastId)).toBe(10);

    const exactNowId = insertEvent({
      eventCode: 'EVT-EXACT-NOW',
      eventDatetime: FIXED_NOW.toISOString(),
      availableSeats: 10,
    });
    const exactNowRes = await request(app)
      .post(`/api/events/${exactNowId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 });

    expect(exactNowRes.status).toBe(409);
    expect(exactNowRes.body.success).toBe(false);
    expect(availableSeatsFor(exactNowId)).toBe(10);
    expect(bookingCount()).toBe(0);
  });
});
