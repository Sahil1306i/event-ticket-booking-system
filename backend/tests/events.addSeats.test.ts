import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import type Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createDatabase } from '../src/database';

const TEST_JWT_SECRET = 'test-secret-for-events-add-seats';
const FIXED_NOW = new Date('2026-12-15T12:00:00.000Z');

function makeToken(userId: number, role: 'USER' | 'ADMIN'): string {
  return jwt.sign({ userId, role }, TEST_JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '24h',
  });
}

function runWorker(scriptBody: string, workerData: Record<string, unknown>): Promise<{
  ok: boolean;
  errorName?: string;
  tickets?: number;
}> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(scriptBody, { eval: true, workerData });
    let settled = false;
    worker.on('message', (msg) => {
      settled = true;
      resolve(msg);
    });
    worker.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
  });
}

describe('POST /api/events/:id/add-seats', () => {
  let tempDir: string;
  let dbPath: string;
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let userToken: string;
  let userIds: number[];

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'events-add-seats-'));
    dbPath = path.join(tempDir, 'test.db');
    db = createDatabase(dbPath);
    app = createApp({
      db,
      jwtSecret: TEST_JWT_SECRET,
      now: () => FIXED_NOW,
    });

    const adminRes = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Admin User', 'admin@events-add-seats.test', 'hash', 'ADMIN');

    userIds = [];
    for (let i = 1; i <= 6; i += 1) {
      const u = db
        .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
        .run(`User ${i}`, `u${i}@example.com`, 'hash', 'USER');
      userIds.push(Number(u.lastInsertRowid));
    }
    adminToken = makeToken(Number(adminRes.lastInsertRowid), 'ADMIN');
    userToken = makeToken(userIds[0]!, 'USER');
  });

  afterEach(() => {
    if (db.open) {
      db.close();
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function insertEvent(availableSeats: number): number {
    const res = db
      .prepare(
        `INSERT INTO events (
           event_code, name, venue, category, event_datetime, ticket_price, available_seats, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `EVT-SEATS-${Date.now()}-${Math.random()}`,
        'Arena Show',
        'Main Stadium',
        'Music',
        '2026-12-25T18:00:00.000Z',
        50000,
        availableSeats,
        '2026-12-10T10:00:00.000Z',
        '2026-12-10T10:00:00.000Z'
      );
    return Number(res.lastInsertRowid);
  }

  function seatsFor(eventId: number): number {
    const row = db.prepare('SELECT available_seats FROM events WHERE id = ?').get(eventId) as {
      available_seats: number;
    };
    return row.available_seats;
  }

  it('adds seats atomically when requested by an administrator and updates updatedAt', async () => {
    const eventId = insertEvent(20);

    const response = await request(app)
      .post(`/api/events/${eventId}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 50 });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.event).toMatchObject({
      id: eventId,
      availableSeats: 70,
      updatedAt: FIXED_NOW.toISOString(),
    });
    expect(seatsFor(eventId)).toBe(70);
  });

  it('allows adding seats to a sold-out event', async () => {
    const eventId = insertEvent(0);

    const response = await request(app)
      .post(`/api/events/${eventId}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 25 });

    expect(response.status).toBe(200);
    expect(response.body.data.event.availableSeats).toBe(25);
    expect(seatsFor(eventId)).toBe(25);
  });

  it('rejects normal users with HTTP 403 and unauthenticated requests with HTTP 401', async () => {
    const eventId = insertEvent(10);

    const unauth = await request(app)
      .post(`/api/events/${eventId}/add-seats`)
      .send({ seats: 10 });
    expect(unauth.status).toBe(401);

    const forbidden = await request(app)
      .post(`/api/events/${eventId}/add-seats`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ seats: 10 });
    expect(forbidden.status).toBe(403);

    expect(seatsFor(eventId)).toBe(10);
  });

  it('returns HTTP 404 for nonexistent event and HTTP 400 for invalid event IDs', async () => {
    const missing = await request(app)
      .post('/api/events/99999/add-seats')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 10 });
    expect(missing.status).toBe(404);

    for (const badId of ['abc', '0', '-3']) {
      const bad = await request(app)
        .post(`/api/events/${badId}/add-seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ seats: 10 });
      expect(bad.status).toBe(400);
    }
  });

  it('rejects zero, negative, fractional, non-numeric, missing seats, and unknown fields without modifying inventory', async () => {
    const eventId = insertEvent(15);

    const invalidPayloads = [
      { seats: 0 },
      { seats: -5 },
      { seats: 2.5 },
      { seats: '10' },
      {},
      { seats: 10, extra: true },
    ];

    for (const body of invalidPayloads) {
      const response = await request(app)
        .post(`/api/events/${eventId}/add-seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send(body);

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    }

    expect(seatsFor(eventId)).toBe(15);
  });

  it('prevents numeric overflow when adding seats exceeds safe integer range', async () => {
    const eventId = insertEvent(Number.MAX_SAFE_INTEGER - 5);

    const response = await request(app)
      .post(`/api/events/${eventId}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 10 });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(seatsFor(eventId)).toBe(Number.MAX_SAFE_INTEGER - 5);
  });

  it('preserves exact inventory under concurrent bookings and seat additions across worker threads', async () => {
    const eventId = insertEvent(10);

    const dbMod = path.resolve(__dirname, '../src/database/index.ts').replace(/\\/g, '\\\\');
    const eventRepoMod = path.resolve(__dirname, '../src/repositories/eventRepository.ts').replace(/\\/g, '\\\\');
    const eventServiceMod = path.resolve(__dirname, '../src/services/eventService.ts').replace(/\\/g, '\\\\');
    const bookingRepoMod = path.resolve(__dirname, '../src/repositories/bookingRepository.ts').replace(/\\/g, '\\\\');
    const bookingServiceMod = path.resolve(__dirname, '../src/services/bookingService.ts').replace(/\\/g, '\\\\');

    const bookWorker = `
      require('tsx/cjs');
      const { parentPort, workerData } = require('node:worker_threads');
      const { createDatabase } = require('${dbMod}');
      const { EventRepository } = require('${eventRepoMod}');
      const { BookingRepository } = require('${bookingRepoMod}');
      const { BookingService } = require('${bookingServiceMod}');

      const conn = createDatabase(workerData.dbPath);
      try {
        const service = new BookingService(
          conn,
          new EventRepository(conn),
          new BookingRepository(conn),
          () => new Date(workerData.nowIso)
        );
        const booking = service.bookEvent(workerData.userId, workerData.eventId, 2);
        parentPort.postMessage({ ok: true, tickets: booking.tickets });
      } catch (err) {
        parentPort.postMessage({ ok: false, errorName: err && err.name ? err.name : 'Error' });
      } finally {
        conn.close();
      }
    `;

    const addSeatsWorker = `
      require('tsx/cjs');
      const { parentPort, workerData } = require('node:worker_threads');
      const { createDatabase } = require('${dbMod}');
      const { EventRepository } = require('${eventRepoMod}');
      const { EventService } = require('${eventServiceMod}');

      const conn = createDatabase(workerData.dbPath);
      try {
        const service = new EventService(new EventRepository(conn), () => new Date(workerData.nowIso), conn);
        service.addSeats(workerData.eventId, 10);
        parentPort.postMessage({ ok: true });
      } catch (err) {
        parentPort.postMessage({ ok: false, errorName: err && err.name ? err.name : 'Error' });
      } finally {
        conn.close();
      }
    `;

    const bookPromises = userIds.map((uid) =>
      runWorker(bookWorker, {
        dbPath,
        userId: uid,
        eventId,
        nowIso: FIXED_NOW.toISOString(),
      })
    );
    const addPromises = [1, 2].map(() =>
      runWorker(addSeatsWorker, {
        dbPath,
        eventId,
        nowIso: FIXED_NOW.toISOString(),
      })
    );

    const allResults = await Promise.all([...bookPromises, ...addPromises]);
    const addResults = allResults.slice(bookPromises.length);
    const bookResults = allResults.slice(0, bookPromises.length);

    expect(addResults.every((r) => r.ok)).toBe(true);
    for (const r of bookResults) {
      if (!r.ok) {
        expect(r.errorName).toBe('ConflictError');
      }
    }

    const bookedTickets = bookResults.filter((r) => r.ok).length * 2;
    expect(seatsFor(eventId)).toBe(10 + 20 - bookedTickets);
  }, 20000);
});
