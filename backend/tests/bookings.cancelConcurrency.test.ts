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

const TEST_JWT_SECRET = 'test-secret-for-bookings-cancel-concurrency';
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

describe('Booking cancellation transactions and concurrency', () => {
  let tempDir: string;
  let dbPath: string;
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let userIds: number[];

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookings-cancel-conc-'));
    dbPath = path.join(tempDir, 'test.db');
    db = createDatabase(dbPath);
    app = createApp({
      db,
      jwtSecret: TEST_JWT_SECRET,
      now: () => FIXED_NOW,
    });

    const admin = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Admin', 'admin@example.com', 'hash-admin', 'ADMIN');
    adminToken = makeToken(Number(admin.lastInsertRowid), 'ADMIN');

    userIds = [];
    for (let i = 1; i <= 8; i += 1) {
      const res = db
        .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
        .run(`User ${i}`, `user${i}@example.com`, `hash-${i}`, 'USER');
      userIds.push(Number(res.lastInsertRowid));
    }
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
        `INSERT INTO events (event_code, name, venue, category, event_datetime, ticket_price, available_seats)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `EVT-CC-${Date.now()}-${Math.random()}`,
        'Concurrent Cancel Show',
        'Main Arena',
        'Music',
        '2026-12-25T18:00:00.000Z',
        50000,
        availableSeats
      );
    return Number(res.lastInsertRowid);
  }

  function insertBooking(userId: number, eventId: number, tickets: number): number {
    const res = db
      .prepare(
        `INSERT INTO bookings (user_id, event_id, tickets, total_price, booked_at, status)
         VALUES (?, ?, ?, ?, ?, 'CONFIRMED')`
      )
      .run(userId, eventId, tickets, tickets * 50000, '2026-12-14T10:00:00.000Z');
    return Number(res.lastInsertRowid);
  }

  const dbMod = path.resolve(__dirname, '../src/database/index.ts').replace(/\\/g, '\\\\');
  const eventRepoMod = path.resolve(__dirname, '../src/repositories/eventRepository.ts').replace(/\\/g, '\\\\');
  const eventServiceMod = path.resolve(__dirname, '../src/services/eventService.ts').replace(/\\/g, '\\\\');
  const bookingRepoMod = path.resolve(__dirname, '../src/repositories/bookingRepository.ts').replace(/\\/g, '\\\\');
  const bookingServiceMod = path.resolve(__dirname, '../src/services/bookingService.ts').replace(/\\/g, '\\\\');

  it('rolls back booking status to CONFIRMED when seat restoration fails', async () => {
    const eventId = insertEvent(7);
    const bookingId = insertBooking(userIds[0]!, eventId, 3);
    const userToken = makeToken(userIds[0]!, 'USER');

    db.exec(`
      CREATE TRIGGER fail_seat_restore
      BEFORE UPDATE ON events
      WHEN NEW.available_seats > OLD.available_seats
      BEGIN
        SELECT RAISE(ABORT, 'Simulated seat restoration failure');
      END;
    `);

    const response = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${userToken}`);

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      success: false,
      message: 'Internal server error',
    });

    const bookingRow = db
      .prepare('SELECT status FROM bookings WHERE id = ?')
      .get(bookingId) as { status: string };
    expect(bookingRow.status).toBe('CONFIRMED');

    const eventRow = db
      .prepare('SELECT available_seats FROM events WHERE id = ?')
      .get(eventId) as { available_seats: number };
    expect(eventRow.available_seats).toBe(7);
  });

  it('prevents simultaneous cancellation requests for the same booking from restoring seats twice', async () => {
    const eventId = insertEvent(5);
    const bookingId = insertBooking(userIds[0]!, eventId, 3);

    const cancelWorker = `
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
        service.cancelBooking(workerData.userId, workerData.bookingId);
        parentPort.postMessage({ ok: true });
      } catch (err) {
        parentPort.postMessage({ ok: false, errorName: err && err.name ? err.name : 'Error' });
      } finally {
        conn.close();
      }
    `;

    const outcomes = await Promise.all(
      Array.from({ length: 8 }, () =>
        runWorker(cancelWorker, {
          dbPath,
          userId: userIds[0]!,
          bookingId,
          nowIso: FIXED_NOW.toISOString(),
        })
      )
    );

    const successes = outcomes.filter((o) => o.ok);
    const failures = outcomes.filter((o) => !o.ok);

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(7);
    for (const f of failures) {
      expect(f.errorName).toBe('ConflictError');
    }

    const bookingRow = db
      .prepare('SELECT status FROM bookings WHERE id = ?')
      .get(bookingId) as { status: string };
    expect(bookingRow.status).toBe('CANCELLED');

    const eventRow = db
      .prepare('SELECT available_seats FROM events WHERE id = ?')
      .get(eventId) as { available_seats: number };
    expect(eventRow.available_seats).toBe(8);
  }, 20000);

  it('preserves inventory consistency under concurrent bookings and cancellations', async () => {
    const eventId = insertEvent(4);
    const cancelBooking1 = insertBooking(userIds[0]!, eventId, 2);
    const cancelBooking2 = insertBooking(userIds[1]!, eventId, 2);

    const cancelWorker = `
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
        service.cancelBooking(workerData.userId, workerData.bookingId);
        parentPort.postMessage({ ok: true, tickets: 2 });
      } catch (err) {
        parentPort.postMessage({ ok: false, errorName: err && err.name ? err.name : 'Error' });
      } finally {
        conn.close();
      }
    `;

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

    const cancelPromises = [
      runWorker(cancelWorker, {
        dbPath,
        userId: userIds[0]!,
        bookingId: cancelBooking1,
        nowIso: FIXED_NOW.toISOString(),
      }),
      runWorker(cancelWorker, {
        dbPath,
        userId: userIds[1]!,
        bookingId: cancelBooking2,
        nowIso: FIXED_NOW.toISOString(),
      }),
    ];

    const bookPromises = userIds.slice(2, 7).map((uid) =>
      runWorker(bookWorker, {
        dbPath,
        userId: uid,
        eventId,
        nowIso: FIXED_NOW.toISOString(),
      })
    );

    const results = await Promise.all([...cancelPromises, ...bookPromises]);
    const cancelResults = results.slice(0, 2);
    const bookResults = results.slice(2);

    expect(cancelResults.every((r) => r.ok)).toBe(true);
    for (const b of bookResults) {
      if (!b.ok) {
        expect(b.errorName).toBe('ConflictError');
      }
    }

    const successfulNewBookings = bookResults.filter((b) => b.ok).length;
    const eventRow = db
      .prepare('SELECT available_seats FROM events WHERE id = ?')
      .get(eventId) as { available_seats: number };
    expect(eventRow.available_seats).toBe(4 + 4 - successfulNewBookings * 2);

    const confirmedSummary = db
      .prepare("SELECT COALESCE(SUM(tickets), 0) AS total FROM bookings WHERE event_id = ? AND status = 'CONFIRMED'")
      .get(eventId) as { total: number };
    expect(confirmedSummary.total).toBe(successfulNewBookings * 2);
  }, 20000);

  it('preserves inventory consistency under concurrent admin seat additions and cancellations', async () => {
    const eventId = insertEvent(5);
    const b1 = insertBooking(userIds[0]!, eventId, 2);
    const b2 = insertBooking(userIds[1]!, eventId, 2);
    const b3 = insertBooking(userIds[2]!, eventId, 2);

    const cancelWorker = `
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
        service.cancelBooking(workerData.userId, workerData.bookingId);
        parentPort.postMessage({ ok: true });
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

    const tasks = [
      runWorker(cancelWorker, { dbPath, userId: userIds[0]!, bookingId: b1, nowIso: FIXED_NOW.toISOString() }),
      runWorker(cancelWorker, { dbPath, userId: userIds[1]!, bookingId: b2, nowIso: FIXED_NOW.toISOString() }),
      runWorker(cancelWorker, { dbPath, userId: userIds[2]!, bookingId: b3, nowIso: FIXED_NOW.toISOString() }),
      runWorker(addSeatsWorker, { dbPath, eventId, nowIso: FIXED_NOW.toISOString() }),
      runWorker(addSeatsWorker, { dbPath, eventId, nowIso: FIXED_NOW.toISOString() }),
    ];

    const outcomes = await Promise.all(tasks);
    expect(outcomes.every((o) => o.ok)).toBe(true);

    const eventRow = db
      .prepare('SELECT available_seats FROM events WHERE id = ?')
      .get(eventId) as { available_seats: number };
    expect(eventRow.available_seats).toBe(5 + 6 + 20);

    const cancelledCount = db
      .prepare("SELECT COUNT(*) AS count FROM bookings WHERE event_id = ? AND status = 'CANCELLED'")
      .get(eventId) as { count: number };
    expect(cancelledCount.count).toBe(3);
  }, 20000);

  it('prevents admin addSeats from exceeding combined safe-integer capacity when confirmed bookings exist', async () => {
    const eventId = insertEvent(Number.MAX_SAFE_INTEGER - 10);
    const bookingId = insertBooking(userIds[0]!, eventId, 8);
    const userToken = makeToken(userIds[0]!, 'USER');

    // Adding 5 seats leaves availableSeats = MAX_SAFE_INTEGER - 5, which would overflow if 8 confirmed tickets are cancelled
    const unsafeAdd = await request(app)
      .post(`/api/events/${eventId}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 5 });

    expect(unsafeAdd.status).toBe(400);
    expect(unsafeAdd.body.success).toBe(false);

    const afterRejected = db
      .prepare('SELECT available_seats FROM events WHERE id = ?')
      .get(eventId) as { available_seats: number };
    expect(afterRejected.available_seats).toBe(Number.MAX_SAFE_INTEGER - 10);

    // Adding 2 seats keeps availableSeats + confirmedTickets + 2 === MAX_SAFE_INTEGER
    const safeAdd = await request(app)
      .post(`/api/events/${eventId}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 2 });

    expect(safeAdd.status).toBe(200);
    expect(safeAdd.body.data.event.availableSeats).toBe(Number.MAX_SAFE_INTEGER - 8);

    const cancelRes = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${userToken}`);

    expect(cancelRes.status).toBe(200);
    const finalEvent = db
      .prepare('SELECT available_seats FROM events WHERE id = ?')
      .get(eventId) as { available_seats: number };
    expect(finalEvent.available_seats).toBe(Number.MAX_SAFE_INTEGER);
  });
});
