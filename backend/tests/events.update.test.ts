import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createDatabase } from '../src/database';

const TEST_JWT_SECRET = 'test-secret-for-events-update';

function makeToken(userId: number, role: 'USER' | 'ADMIN'): string {
  return jwt.sign({ userId, role }, TEST_JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '24h',
  });
}

describe('PUT /api/events/:id', () => {
  let tempDir: string;
  let db: Database.Database;
  let currentNow: Date;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let userToken: string;
  let eventId: number;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'events-update-'));
    db = createDatabase(path.join(tempDir, 'test.db'));
    currentNow = new Date('2026-12-15T12:00:00.000Z');
    app = createApp({
      db,
      jwtSecret: TEST_JWT_SECRET,
      now: () => currentNow,
    });
    const adminRes = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Admin User', 'admin@events-update.test', 'hash', 'ADMIN');
    const userRes = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Normal User', 'user@events-update.test', 'hash', 'USER');
    adminToken = makeToken(Number(adminRes.lastInsertRowid), 'ADMIN');
    userToken = makeToken(Number(userRes.lastInsertRowid), 'USER');

    const result = db
      .prepare(
        `INSERT INTO events (
           event_code, name, venue, category, event_datetime, ticket_price, available_seats, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'EVT-MAIN',
        'Original Concert',
        'Old Hall',
        'Music',
        '2026-12-25T18:00:00.000Z',
        50000,
        100,
        '2026-12-10T10:00:00.000Z',
        '2026-12-10T10:00:00.000Z'
      );
    eventId = Number(result.lastInsertRowid);
  });

  afterEach(() => {
    if (db.open) {
      db.close();
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function insertBookingFixture(targetEventId: number, status: 'CONFIRMED' | 'CANCELLED' = 'CONFIRMED') {
    const userRes = db
      .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
      .run('Booker', `booker-${Date.now()}-${Math.random()}@example.com`, 'hash');

    const bookingRes = db
      .prepare(
        'INSERT INTO bookings (user_id, event_id, tickets, total_price, status) VALUES (?, ?, ?, ?, ?)'
      )
      .run(userRes.lastInsertRowid, targetEventId, 2, 100000, status);

    return Number(bookingRes.lastInsertRowid);
  }

  it('updates all fields of an event and refreshes updatedAt when no bookings exist', async () => {
    currentNow = new Date('2026-12-16T09:30:00.000Z');

    const response = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: '  evt-updated  ',
        name: '  Updated Concert  ',
        venue: '  New Arena  ',
        category: 'Live Music',
        eventDatetime: '2026-12-26T19:00:00Z',
        ticketPrice: 75000,
        availableSeats: 200,
      });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.event).toMatchObject({
      id: eventId,
      eventCode: 'EVT-UPDATED',
      name: 'Updated Concert',
      venue: 'New Arena',
      category: 'Live Music',
      eventDatetime: '2026-12-26T19:00:00.000Z',
      ticketPrice: 75000,
      availableSeats: 200,
      createdAt: '2026-12-10T10:00:00.000Z',
      updatedAt: '2026-12-16T09:30:00.000Z',
    });
  });

  it('allows retaining the same eventCode regardless of input casing', async () => {
    const response = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'evt-main',
        name: 'Renamed Concert',
        venue: 'Old Hall',
        category: 'Music',
        eventDatetime: '2026-12-25T18:00:00.000Z',
        ticketPrice: 50000,
        availableSeats: 100,
      });

    expect(response.status).toBe(200);
    expect(response.body.data.event.eventCode).toBe('EVT-MAIN');
    expect(response.body.data.event.name).toBe('Renamed Concert');
  });

  it("rejects updating eventCode to another existing event's code with HTTP 409", async () => {
    db.prepare(
      `INSERT INTO events (event_code, name, venue, category, event_datetime, ticket_price, available_seats)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run('EVT-OTHER', 'Other Show', 'Venue 2', 'Arts', '2026-12-28T18:00:00.000Z', 40000, 50);

    const response = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'evt-other',
        name: 'Updated Concert',
        venue: 'Old Hall',
        category: 'Music',
        eventDatetime: '2026-12-25T18:00:00.000Z',
        ticketPrice: 50000,
        availableSeats: 100,
      });

    expect(response.status).toBe(409);
    expect(response.body.success).toBe(false);
  });

  it('returns HTTP 404 for a nonexistent event', async () => {
    const response = await request(app)
      .put('/api/events/99999')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'EVT-MAIN',
        name: 'Updated Concert',
        venue: 'Old Hall',
        category: 'Music',
        eventDatetime: '2026-12-25T18:00:00.000Z',
        ticketPrice: 50000,
        availableSeats: 100,
      });

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
  });

  it('rejects invalid event IDs and invalid request bodies with HTTP 400', async () => {
    for (const badId of ['abc', '0', '-5']) {
      const badIdRes = await request(app)
        .put(`/api/events/${badId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: 'EVT-MAIN',
          name: 'Updated',
          venue: 'Hall',
          category: 'Music',
          eventDatetime: '2026-12-25T18:00:00.000Z',
          ticketPrice: 50000,
          availableSeats: 100,
        });
      expect(badIdRes.status).toBe(400);
    }

    const badBodyRes = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Partial update not allowed' });
    expect(badBodyRes.status).toBe(400);
  });

  it('rejects non-admin users with HTTP 403 and unauthenticated requests with HTTP 401', async () => {
    const payload = {
      eventCode: 'EVT-MAIN',
      name: 'Updated',
      venue: 'Hall',
      category: 'Music',
      eventDatetime: '2026-12-25T18:00:00.000Z',
      ticketPrice: 50000,
      availableSeats: 100,
    };

    const unauth = await request(app).put(`/api/events/${eventId}`).send(payload);
    expect(unauth.status).toBe(401);

    const forbidden = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${userToken}`)
      .send(payload);
    expect(forbidden.status).toBe(403);
  });

  it('allows safe metadata or ticketPrice updates when bookings exist and preserves historical booking prices', async () => {
    const bookingId = insertBookingFixture(eventId, 'CONFIRMED');

    const response = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'EVT-MAIN',
        name: 'Updated Title After Booking',
        venue: 'Updated Venue',
        category: 'Music',
        eventDatetime: '2026-12-25T18:00:00.000Z',
        ticketPrice: 80000,
        availableSeats: 100,
      });

    expect(response.status).toBe(200);
    expect(response.body.data.event.ticketPrice).toBe(80000);

    const booking = db
      .prepare('SELECT total_price FROM bookings WHERE id = ?')
      .get(bookingId) as { total_price: number };
    expect(booking.total_price).toBe(100000);
  });

  it('rejects changing eventDatetime or availableSeats when bookings exist', async () => {
    insertBookingFixture(eventId, 'CONFIRMED');

    const dateChange = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'EVT-MAIN',
        name: 'Original Concert',
        venue: 'Old Hall',
        category: 'Music',
        eventDatetime: '2026-12-29T18:00:00.000Z',
        ticketPrice: 50000,
        availableSeats: 100,
      });
    expect(dateChange.status).toBe(409);
    expect(dateChange.body.success).toBe(false);

    const seatsChange = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'EVT-MAIN',
        name: 'Original Concert',
        venue: 'Old Hall',
        category: 'Music',
        eventDatetime: '2026-12-25T18:00:00.000Z',
        ticketPrice: 50000,
        availableSeats: 250,
      });
    expect(seatsChange.status).toBe(409);
    expect(seatsChange.body.success).toBe(false);
  });
});
