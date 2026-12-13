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

const TEST_JWT_SECRET = 'test-secret-for-bookings-concurrency';
const FIXED_NOW = new Date('2026-12-15T12:00:00.000Z');

function makeToken(userId: number, role: 'USER' | 'ADMIN'): string {
  return jwt.sign({ userId, role }, TEST_JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '24h',
  });
}

interface WorkerOutcome {
  ok: boolean;
  errorName?: string;
  errorMessage?: string;
  tickets?: number;
}

function runWorker(scriptBody: string, workerData: Record<string, unknown>): Promise<WorkerOutcome> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(scriptBody, {
      eval: true,
      workerData,
    });

    let settled = false;
    worker.on('message', (msg: WorkerOutcome) => {
      settled = true;
      resolve(msg);
    });
    worker.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    worker.on('exit', (code) => {
      if (!settled && code !== 0) {
        reject(new Error(`Worker exited with code ${code}`));
      }
    });
  });
}

describe('Booking transactions and concurrency safety', () => {
  let tempDir: string;
  let dbPath: string;
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let userIds: number[];

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookings-concurrency-'));
    dbPath = path.join(tempDir, 'test.db');
    db = createDatabase(dbPath);
    app = createApp({
      db,
      jwtSecret: TEST_JWT_SECRET,
      now: () => FIXED_NOW,
    });

    const adminRes = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Admin', 'admin@example.com', 'hash-admin', 'ADMIN');
    adminToken = makeToken(Number(adminRes.lastInsertRowid), 'ADMIN');

    userIds = [];
    for (let i = 1; i <= 12; i += 1) {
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

  function insertEvent(availableSeats: number, ticketPrice = 50000): number {
    const res = db
      .prepare(
        `INSERT INTO events (event_code, name, venue, category, event_datetime, ticket_price, available_seats)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `EVT-${Date.now()}-${Math.random()}`,
        'Concurrent Show',
        'Main Arena',
        'Music',
        '2026-12-25T18:00:00.000Z',
        ticketPrice,
        availableSeats
      );
    return Number(res.lastInsertRowid);
  }

  it('rolls back seat deduction when booking insertion fails inside the transaction', async () => {
    const eventId = insertEvent(10);
    const userToken = makeToken(userIds[0]!, 'USER');

    db.exec(`
      CREATE TRIGGER fail_booking_insert
      BEFORE INSERT ON bookings
      BEGIN
        SELECT RAISE(ABORT, 'Simulated booking insert failure');
      END;
    `);

    const response = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 3 });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      success: false,
      message: 'Internal server error',
    });

    const eventRow = db
      .prepare('SELECT available_seats FROM events WHERE id = ?')
      .get(eventId) as { available_seats: number };
    expect(eventRow.available_seats).toBe(10);

    const bookingsCount = db.prepare('SELECT COUNT(*) AS count FROM bookings').get() as {
      count: number;
    };
    expect(bookingsCount.count).toBe(0);
  });

  it('preserves historical booking totalPrice when event ticketPrice is updated later', async () => {
    const eventId = insertEvent(20, 40000);
    const userToken = makeToken(userIds[0]!, 'USER');

    const bookRes = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 2 });

    expect(bookRes.status).toBe(201);
    expect(bookRes.body.data.booking.totalPrice).toBe(80000);
    const bookingId = bookRes.body.data.booking.id as number;

    const eventRow = db
      .prepare('SELECT event_code, name, venue, category, event_datetime, available_seats FROM events WHERE id = ?')
      .get(eventId) as {
      event_code: string;
      name: string;
      venue: string;
      category: string;
      event_datetime: string;
      available_seats: number;
    };

    const updateRes = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: eventRow.event_code,
        name: eventRow.name,
        venue: eventRow.venue,
        category: eventRow.category,
        eventDatetime: eventRow.event_datetime,
        ticketPrice: 95000,
        availableSeats: eventRow.available_seats,
      });

    expect(updateRes.status).toBe(200);

    const bookingRow = db
      .prepare('SELECT total_price FROM bookings WHERE id = ?')
      .get(bookingId) as { total_price: number };
    expect(bookingRow.total_price).toBe(80000);
  });

  it('prevents overselling when multiple users book limited seats concurrently across worker threads', async () => {
    const eventId = insertEvent(5, 30000);

    const databaseModulePath = path.resolve(__dirname, '../src/database/index.ts').replace(/\\/g, '\\\\');
    const eventRepoPath = path.resolve(__dirname, '../src/repositories/eventRepository.ts').replace(/\\/g, '\\\\');
    const bookingRepoPath = path.resolve(__dirname, '../src/repositories/bookingRepository.ts').replace(/\\/g, '\\\\');
    const bookingServicePath = path.resolve(__dirname, '../src/services/bookingService.ts').replace(/\\/g, '\\\\');

    const workerScript = `
      require('tsx/cjs');
      const { parentPort, workerData } = require('node:worker_threads');
      const { createDatabase } = require('${databaseModulePath}');
      const { EventRepository } = require('${eventRepoPath}');
      const { BookingRepository } = require('${bookingRepoPath}');
      const { BookingService } = require('${bookingServicePath}');

      const conn = createDatabase(workerData.dbPath);
      try {
        const eventRepo = new EventRepository(conn);
        const bookingRepo = new BookingRepository(conn);
        const bookingService = new BookingService(conn, eventRepo, bookingRepo, () => new Date(workerData.nowIso));
        const booking = bookingService.bookEvent(workerData.userId, workerData.eventId, workerData.tickets);
        parentPort.postMessage({ ok: true, tickets: booking.tickets });
      } catch (err) {
        parentPort.postMessage({
          ok: false,
          errorName: err && err.name ? err.name : 'Error',
          errorMessage: err && err.message ? err.message : String(err),
        });
      } finally {
        conn.close();
      }
    `;

    const outcomes = await Promise.all(
      userIds.map((uid) =>
        runWorker(workerScript, {
          dbPath,
          userId: uid,
          eventId,
          tickets: 1,
          nowIso: FIXED_NOW.toISOString(),
        })
      )
    );

    const successes = outcomes.filter((o) => o.ok);
    const failures = outcomes.filter((o) => !o.ok);

    expect(successes).toHaveLength(5);
    expect(failures).toHaveLength(7);
    for (const failure of failures) {
      expect(failure.errorName).toBe('ConflictError');
    }

    const eventRow = db
      .prepare('SELECT available_seats FROM events WHERE id = ?')
      .get(eventId) as { available_seats: number };
    expect(eventRow.available_seats).toBe(0);

    const bookingSummary = db
      .prepare("SELECT COUNT(*) AS count, COALESCE(SUM(tickets), 0) AS totalTickets FROM bookings WHERE event_id = ? AND status = 'CONFIRMED'")
      .get(eventId) as { count: number; totalTickets: number };
    expect(bookingSummary).toEqual({ count: 5, totalTickets: 5 });
  }, 20000);

  it('prevents concurrent event updates from overwriting completed bookings with stale inventory', async () => {
    const eventId = insertEvent(10, 50000);

    const databaseModulePath = path.resolve(__dirname, '../src/database/index.ts').replace(/\\/g, '\\\\');
    const eventRepoPath = path.resolve(__dirname, '../src/repositories/eventRepository.ts').replace(/\\/g, '\\\\');
    const eventServicePath = path.resolve(__dirname, '../src/services/eventService.ts').replace(/\\/g, '\\\\');
    const bookingRepoPath = path.resolve(__dirname, '../src/repositories/bookingRepository.ts').replace(/\\/g, '\\\\');
    const bookingServicePath = path.resolve(__dirname, '../src/services/bookingService.ts').replace(/\\/g, '\\\\');

    const bookWorkerScript = `
      require('tsx/cjs');
      const { parentPort, workerData } = require('node:worker_threads');
      const { createDatabase } = require('${databaseModulePath}');
      const { EventRepository } = require('${eventRepoPath}');
      const { BookingRepository } = require('${bookingRepoPath}');
      const { BookingService } = require('${bookingServicePath}');

      const conn = createDatabase(workerData.dbPath);
      try {
        const bookingService = new BookingService(
          conn,
          new EventRepository(conn),
          new BookingRepository(conn),
          () => new Date(workerData.nowIso)
        );
        const booking = bookingService.bookEvent(workerData.userId, workerData.eventId, 2);
        parentPort.postMessage({ ok: true, tickets: booking.tickets });
      } catch (err) {
        parentPort.postMessage({
          ok: false,
          errorName: err && err.name ? err.name : 'Error',
          errorMessage: err && err.message ? err.message : String(err),
        });
      } finally {
        conn.close();
      }
    `;

    const updateWorkerScript = `
      require('tsx/cjs');
      const { parentPort, workerData } = require('node:worker_threads');
      const { createDatabase } = require('${databaseModulePath}');
      const { EventRepository } = require('${eventRepoPath}');
      const { EventService } = require('${eventServicePath}');

      const conn = createDatabase(workerData.dbPath);
      try {
        const eventRepo = new EventRepository(conn);
        const eventService = new EventService(eventRepo, () => new Date(workerData.nowIso), conn);
        const current = eventRepo.findById(workerData.eventId);
        eventService.updateEvent(workerData.eventId, {
          eventCode: current.eventCode,
          name: 'Admin Updated Title',
          venue: current.venue,
          category: current.category,
          eventDatetime: '2026-12-30T18:00:00.000Z',
          ticketPrice: current.ticketPrice,
          availableSeats: 50,
        });
        parentPort.postMessage({ ok: true });
      } catch (err) {
        parentPort.postMessage({
          ok: false,
          errorName: err && err.name ? err.name : 'Error',
          errorMessage: err && err.message ? err.message : String(err),
        });
      } finally {
        conn.close();
      }
    `;

    const tasks = [
      ...userIds.slice(0, 4).map((uid) =>
        runWorker(bookWorkerScript, {
          dbPath,
          userId: uid,
          eventId,
          nowIso: FIXED_NOW.toISOString(),
        })
      ),
      runWorker(updateWorkerScript, {
        dbPath,
        eventId,
        nowIso: FIXED_NOW.toISOString(),
      }),
    ];

    const results = await Promise.all(tasks);
    const updateOutcome = results[results.length - 1]!;
    const bookingOutcomes = results.slice(0, -1);

    for (const outcome of results) {
      if (!outcome.ok) {
        expect(outcome.errorName).toBe('ConflictError');
      }
    }

    const bookingSummary = db
      .prepare("SELECT COALESCE(SUM(tickets), 0) AS totalTickets FROM bookings WHERE event_id = ? AND status = 'CONFIRMED'")
      .get(eventId) as { totalTickets: number };
    const eventRow = db
      .prepare('SELECT available_seats FROM events WHERE id = ?')
      .get(eventId) as { available_seats: number };

    const expectedBooked = bookingOutcomes.filter((b) => b.ok).length * 2;
    expect(bookingSummary.totalTickets).toBe(expectedBooked);

    const startingInventory = updateOutcome.ok ? 50 : 10;
    expect(eventRow.available_seats).toBe(startingInventory - expectedBooked);
  }, 20000);
});
