import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, initializeSchema } from '../src/database';

describe('Database layer', () => {
  let tempDir: string;
  let openDbs: Database.Database[];

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'event-booking-db-'));
    openDbs = [];
  });

  afterEach(() => {
    for (const db of openDbs) {
      if (db.open) {
        db.close();
      }
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
    delete process.env.DATABASE_PATH;
  });

  function openTempDb(filename = 'test.db'): { db: Database.Database; dbPath: string } {
    const dbPath = path.join(tempDir, 'nested', filename);
    const db = createDatabase(dbPath);
    openDbs.push(db);
    return { db, dbPath };
  }

  describe('initialization and configuration', () => {
    it('creates tables, indexes, parent directories, and enables foreign keys', () => {
      const { db, dbPath } = openTempDb();

      expect(fs.existsSync(dbPath)).toBe(true);

      const fkSetting = db.pragma('foreign_keys', { simple: true });
      expect(fkSetting).toBe(1);

      const tables = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        )
        .all() as Array<{ name: string }>;

      expect(tables.map((t) => t.name)).toEqual(['bookings', 'events', 'users']);

      const indexes = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%' ORDER BY name")
        .all() as Array<{ name: string }>;

      expect(indexes.map((i) => i.name)).toEqual([
        'idx_bookings_event_id',
        'idx_bookings_status',
        'idx_bookings_user_id',
        'idx_events_category',
        'idx_events_datetime',
      ]);
    });

    it('uses DATABASE_PATH from environment when no path argument is passed', () => {
      const envDbPath = path.join(tempDir, 'env-configured.db');
      process.env.DATABASE_PATH = envDbPath;

      const db = createDatabase();
      openDbs.push(db);

      expect(fs.existsSync(envDbPath)).toBe(true);
    });
  });

  describe('persistence and defaults', () => {
    it('persists users, events, and bookings across database reopens with UTC timestamps and integer paise', () => {
      const { db, dbPath } = openTempDb('persist.db');

      const userResult = db
        .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
        .run('Alice', 'alice@example.com', 'hashed-secret');

      const eventResult = db
        .prepare(
          `INSERT INTO events (event_code, name, venue, category, event_datetime, ticket_price, available_seats)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run('EVT-001', 'Tech Conf', 'Main Hall', 'Tech', '2026-12-20T18:00:00.000Z', 49900, 100);

      const bookingResult = db
        .prepare(
          `INSERT INTO bookings (user_id, event_id, tickets, total_price)
           VALUES (?, ?, ?, ?)`
        )
        .run(userResult.lastInsertRowid, eventResult.lastInsertRowid, 2, 99800);

      db.close();

      const reopenedDb = createDatabase(dbPath);
      openDbs.push(reopenedDb);

      const user = reopenedDb
        .prepare('SELECT id, name, email, role, created_at FROM users WHERE id = ?')
        .get(userResult.lastInsertRowid) as {
        id: number;
        name: string;
        email: string;
        role: string;
        created_at: string;
      };

      expect(user.name).toBe('Alice');
      expect(user.email).toBe('alice@example.com');
      expect(user.role).toBe('USER');
      expect(user.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

      const event = reopenedDb
        .prepare(
          'SELECT event_code, ticket_price, available_seats, created_at, updated_at FROM events WHERE id = ?'
        )
        .get(eventResult.lastInsertRowid) as {
        event_code: string;
        ticket_price: number;
        available_seats: number;
        created_at: string;
        updated_at: string;
      };

      expect(event.event_code).toBe('EVT-001');
      expect(event.ticket_price).toBe(49900);
      expect(event.available_seats).toBe(100);
      expect(event.created_at).toMatch(/Z$/);
      expect(event.updated_at).toMatch(/Z$/);

      const booking = reopenedDb
        .prepare('SELECT tickets, total_price, status, booked_at FROM bookings WHERE id = ?')
        .get(bookingResult.lastInsertRowid) as {
        tickets: number;
        total_price: number;
        status: string;
        booked_at: string;
      };

      expect(booking.tickets).toBe(2);
      expect(booking.total_price).toBe(99800);
      expect(booking.status).toBe('CONFIRMED');
      expect(booking.booked_at).toMatch(/Z$/);
    });
  });

  describe('uniqueness constraints', () => {
    it('enforces case-insensitive uniqueness on users.email', () => {
      const { db } = openTempDb();

      db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)').run(
        'Alice',
        'Alice@Example.com',
        'hash1'
      );

      expect(() =>
        db
          .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
          .run('Alice Clone', 'alice@example.com', 'hash2')
      ).toThrow();

      const found = db
        .prepare('SELECT email FROM users WHERE email = ?')
        .get('ALICE@EXAMPLE.COM') as { email: string } | undefined;
      expect(found?.email).toBe('Alice@Example.com');
    });

    it('enforces uniqueness on events.event_code', () => {
      const { db } = openTempDb();

      const insertEvent = db.prepare(
        `INSERT INTO events (event_code, name, venue, category, event_datetime, ticket_price, available_seats)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );

      insertEvent.run('EVT-100', 'Concert A', 'Arena', 'Music', '2026-12-25T19:00:00.000Z', 150000, 50);

      expect(() =>
        insertEvent.run('EVT-100', 'Concert B', 'Arena 2', 'Music', '2026-12-26T19:00:00.000Z', 200000, 60)
      ).toThrow();
    });
  });

  describe('foreign key constraints', () => {
    it('rejects bookings referencing non-existent user_id or event_id', () => {
      const { db } = openTempDb();

      const userId = db
        .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
        .run('Bob', 'bob@example.com', 'hash').lastInsertRowid;

      const eventId = db
        .prepare(
          `INSERT INTO events (event_code, name, venue, category, event_datetime, ticket_price, available_seats)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run('EVT-200', 'Play', 'Theater', 'Arts', '2026-12-21T17:00:00.000Z', 50000, 20).lastInsertRowid;

      expect(() =>
        db
          .prepare('INSERT INTO bookings (user_id, event_id, tickets, total_price) VALUES (?, ?, ?, ?)')
          .run(99999, eventId, 1, 50000)
      ).toThrow();

      expect(() =>
        db
          .prepare('INSERT INTO bookings (user_id, event_id, tickets, total_price) VALUES (?, ?, ?, ?)')
          .run(userId, 99999, 1, 50000)
      ).toThrow();
    });

    it('prevents deleting an event referenced by a booking', () => {
      const { db } = openTempDb();

      const userId = db
        .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
        .run('Carol', 'carol@example.com', 'hash').lastInsertRowid;

      const eventId = db
        .prepare(
          `INSERT INTO events (event_code, name, venue, category, event_datetime, ticket_price, available_seats)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run('EVT-300', 'Summit', 'Expo Center', 'Business', '2026-12-22T09:00:00.000Z', 100000, 40)
        .lastInsertRowid;

      db.prepare('INSERT INTO bookings (user_id, event_id, tickets, total_price) VALUES (?, ?, ?, ?)').run(
        userId,
        eventId,
        1,
        100000
      );

      expect(() => db.prepare('DELETE FROM events WHERE id = ?').run(eventId)).toThrow();
    });
  });

  describe('NOT NULL and CHECK constraints', () => {
    it('rejects invalid user roles, null values, and blank names', () => {
      const { db } = openTempDb();

      expect(() =>
        db
          .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
          .run('Dave', 'dave@example.com', 'hash', 'SUPERADMIN')
      ).toThrow();

      expect(() =>
        db
          .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
          .run(null, 'dave2@example.com', 'hash')
      ).toThrow();

      expect(() =>
        db
          .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
          .run('   ', 'dave3@example.com', 'hash')
      ).toThrow();
    });

    it('rejects negative or non-integer ticket_price and available_seats', () => {
      const { db } = openTempDb();

      const insertEvent = db.prepare(
        `INSERT INTO events (event_code, name, venue, category, event_datetime, ticket_price, available_seats)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );

      expect(() =>
        insertEvent.run('EVT-NEG-PRICE', 'Show', 'Hall', 'Music', '2026-12-23T18:00:00.000Z', -1, 10)
      ).toThrow();

      expect(() =>
        insertEvent.run('EVT-FLOAT-PRICE', 'Show', 'Hall', 'Music', '2026-12-23T18:00:00.000Z', 99.5, 10)
      ).toThrow();

      expect(() =>
        insertEvent.run('EVT-NEG-SEATS', 'Show', 'Hall', 'Music', '2026-12-23T18:00:00.000Z', 1000, -5)
      ).toThrow();

      expect(() =>
        insertEvent.run('EVT-FLOAT-SEATS', 'Show', 'Hall', 'Music', '2026-12-23T18:00:00.000Z', 1000, 2.5)
      ).toThrow();
    });

    it('rejects invalid booking tickets, total_price, and status', () => {
      const { db } = openTempDb();

      const userId = db
        .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
        .run('Eve', 'eve@example.com', 'hash').lastInsertRowid;

      const eventId = db
        .prepare(
          `INSERT INTO events (event_code, name, venue, category, event_datetime, ticket_price, available_seats)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run('EVT-400', 'Gala', 'Ballroom', 'Social', '2026-12-24T20:00:00.000Z', 25000, 30)
        .lastInsertRowid;

      const insertBooking = db.prepare(
        'INSERT INTO bookings (user_id, event_id, tickets, total_price, status) VALUES (?, ?, ?, ?, ?)'
      );

      expect(() => insertBooking.run(userId, eventId, 0, 0, 'CONFIRMED')).toThrow();
      expect(() => insertBooking.run(userId, eventId, -1, 25000, 'CONFIRMED')).toThrow();
      expect(() => insertBooking.run(userId, eventId, 1, -100, 'CONFIRMED')).toThrow();
      expect(() => insertBooking.run(userId, eventId, 1, 250.5, 'CONFIRMED')).toThrow();
      expect(() => insertBooking.run(userId, eventId, 1, 25000, 'PENDING')).toThrow();
    });
  });

  describe('repeated initialization', () => {
    it('is idempotent and preserves existing data when initialized multiple times', () => {
      const { db, dbPath } = openTempDb('idempotent.db');

      db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)').run(
        'Admin',
        'admin@example.com',
        'hash',
        'ADMIN'
      );

      expect(() => initializeSchema(db)).not.toThrow();
      expect(() => initializeSchema(db)).not.toThrow();
      db.close();

      const secondDb = createDatabase(dbPath);
      openDbs.push(secondDb);

      const countRow = secondDb.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
      expect(countRow.count).toBe(1);
    });
  });
});
