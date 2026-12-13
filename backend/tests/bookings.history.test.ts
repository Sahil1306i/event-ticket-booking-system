import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createDatabase } from '../src/database';

const TEST_JWT_SECRET = 'test-secret-for-bookings-history';
const FIXED_NOW = new Date('2026-12-15T12:00:00.000Z');

function makeToken(userId: number, role: 'USER' | 'ADMIN'): string {
  return jwt.sign({ userId, role }, TEST_JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '24h',
  });
}

describe('GET /api/bookings/me', () => {
  let tempDir: string;
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;
  let aliceId: number;
  let bobId: number;
  let aliceToken: string;
  let bobToken: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookings-history-'));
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
  });

  afterEach(() => {
    if (db.open) {
      db.close();
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function insertEvent(overrides: {
    eventCode: string;
    name: string;
    venue?: string;
    category?: string;
    eventDatetime: string;
    ticketPrice?: number;
  }): number {
    const res = db
      .prepare(
        `INSERT INTO events (event_code, name, venue, category, event_datetime, ticket_price, available_seats)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        overrides.eventCode,
        overrides.name,
        overrides.venue ?? 'Main Hall',
        overrides.category ?? 'Music',
        overrides.eventDatetime,
        overrides.ticketPrice ?? 50000,
        100
      );
    return Number(res.lastInsertRowid);
  }

  function insertBooking(overrides: {
    userId: number;
    eventId: number;
    tickets: number;
    totalPrice: number;
    bookedAt: string;
    status: 'CONFIRMED' | 'CANCELLED';
  }): number {
    const res = db
      .prepare(
        `INSERT INTO bookings (user_id, event_id, tickets, total_price, booked_at, status)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        overrides.userId,
        overrides.eventId,
        overrides.tickets,
        overrides.totalPrice,
        overrides.bookedAt,
        overrides.status
      );
    return Number(res.lastInsertRowid);
  }

  it('returns an empty array when the authenticated user has no bookings', async () => {
    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: { bookings: [] },
    });
  });

  it("retrieves only the authenticated user's bookings with event details, ordered newest first, including CONFIRMED and CANCELLED", async () => {
    const upcomingEventId = insertEvent({
      eventCode: 'EVT-UP',
      name: 'Upcoming Jazz',
      venue: 'Blue Hall',
      category: 'Music',
      eventDatetime: '2026-12-25T18:00:00.000Z',
      ticketPrice: 40000,
    });
    const pastEventId = insertEvent({
      eventCode: 'EVT-PAST',
      name: 'Past Tech Talk',
      venue: 'Auditorium',
      category: 'Technology',
      eventDatetime: '2026-12-10T10:00:00.000Z',
      ticketPrice: 25000,
    });
    const exactNowEventId = insertEvent({
      eventCode: 'EVT-NOW',
      name: 'Starting Now Show',
      venue: 'Studio',
      category: 'Arts',
      eventDatetime: FIXED_NOW.toISOString(),
      ticketPrice: 30000,
    });

    const b1 = insertBooking({
      userId: aliceId,
      eventId: pastEventId,
      tickets: 1,
      totalPrice: 25000,
      bookedAt: '2026-12-01T10:00:00.000Z',
      status: 'CONFIRMED',
    });
    const b2 = insertBooking({
      userId: aliceId,
      eventId: upcomingEventId,
      tickets: 2,
      totalPrice: 80000,
      bookedAt: '2026-12-12T10:00:00.000Z',
      status: 'CANCELLED',
    });
    const b3 = insertBooking({
      userId: aliceId,
      eventId: exactNowEventId,
      tickets: 1,
      totalPrice: 30000,
      bookedAt: '2026-12-12T10:00:00.000Z',
      status: 'CONFIRMED',
    });
    const b4 = insertBooking({
      userId: aliceId,
      eventId: upcomingEventId,
      tickets: 3,
      totalPrice: 120000,
      bookedAt: '2026-12-14T15:00:00.000Z',
      status: 'CONFIRMED',
    });

    // Another user's booking must be excluded
    insertBooking({
      userId: bobId,
      eventId: upcomingEventId,
      tickets: 1,
      totalPrice: 40000,
      bookedAt: '2026-12-14T16:00:00.000Z',
      status: 'CONFIRMED',
    });

    // Update event ticket_price later; historical booking totalPrice must remain unchanged
    db.prepare('UPDATE events SET ticket_price = ? WHERE id = ?').run(99000, upcomingEventId);

    const response = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${aliceToken}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    const bookings = response.body.data.bookings;
    expect(bookings).toHaveLength(4);

    // Deterministic order: bookedAt DESC, id DESC
    expect(bookings.map((b: { id: number }) => b.id)).toEqual([b4, b3, b2, b1]);

    // Confirmed + upcoming => canCancel: true, original totalPrice preserved
    expect(bookings[0]).toEqual({
      id: b4,
      userId: aliceId,
      eventId: upcomingEventId,
      tickets: 3,
      totalPrice: 120000,
      bookedAt: '2026-12-14T15:00:00.000Z',
      status: 'CONFIRMED',
      canCancel: true,
      event: {
        eventCode: 'EVT-UP',
        name: 'Upcoming Jazz',
        venue: 'Blue Hall',
        category: 'Music',
        eventDatetime: '2026-12-25T18:00:00.000Z',
      },
    });

    // Confirmed + starting exactly at now => canCancel: false
    expect(bookings[1].canCancel).toBe(false);
    expect(bookings[1].status).toBe('CONFIRMED');

    // Cancelled + upcoming => canCancel: false
    expect(bookings[2].canCancel).toBe(false);
    expect(bookings[2].status).toBe('CANCELLED');
    expect(bookings[2].totalPrice).toBe(80000);

    // Confirmed + past => canCancel: false
    expect(bookings[3].canCancel).toBe(false);
    expect(bookings[3].status).toBe('CONFIRMED');
  });

  it('rejects unauthenticated requests with HTTP 401', async () => {
    const response = await request(app).get('/api/bookings/me');

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  it('excludes other users bookings when checking a second user', async () => {
    const eventId = insertEvent({
      eventCode: 'EVT-SOLO',
      name: 'Solo Event',
      eventDatetime: '2026-12-26T18:00:00.000Z',
    });

    insertBooking({
      userId: aliceId,
      eventId,
      tickets: 1,
      totalPrice: 50000,
      bookedAt: '2026-12-14T10:00:00.000Z',
      status: 'CONFIRMED',
    });

    const bobRes = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${bobToken}`);

    expect(bobRes.status).toBe(200);
    expect(bobRes.body.data.bookings).toEqual([]);
  });
});
