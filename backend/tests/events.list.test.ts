import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createDatabase } from '../src/database';

const TEST_JWT_SECRET = 'test-secret-for-events-list';
const FIXED_NOW = new Date('2026-12-15T12:00:00.000Z');

function makeToken(userId: number, role: 'USER' | 'ADMIN'): string {
  return jwt.sign({ userId, role }, TEST_JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '24h',
  });
}

describe('GET /api/events', () => {
  let tempDir: string;
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;
  let userToken: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'events-list-'));
    db = createDatabase(path.join(tempDir, 'test.db'));
    app = createApp({
      db,
      jwtSecret: TEST_JWT_SECRET,
      now: () => FIXED_NOW,
    });
    const userRes = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Normal User', 'user@events-list.test', 'hash', 'USER');
    userToken = makeToken(Number(userRes.lastInsertRowid), 'USER');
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
    eventDatetime: string;
    availableSeats?: number;
  }) {
    db.prepare(
      `INSERT INTO events (event_code, name, venue, category, event_datetime, ticket_price, available_seats)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      overrides.eventCode,
      overrides.name,
      'Main Arena',
      'Music',
      overrides.eventDatetime,
      50000,
      overrides.availableSeats ?? 100
    );
  }

  it('returns upcoming events ordered chronologically and includes sold-out events while excluding past/started events', async () => {
    insertEvent({
      eventCode: 'EVT-PAST',
      name: 'Past Show',
      eventDatetime: '2026-12-15T11:59:59.000Z',
    });
    insertEvent({
      eventCode: 'EVT-STARTED',
      name: 'Just Started Show',
      eventDatetime: '2026-12-15T12:00:00.000Z',
    });
    insertEvent({
      eventCode: 'EVT-LATER',
      name: 'Later Concert',
      eventDatetime: '2026-12-25T18:00:00.000Z',
    });
    insertEvent({
      eventCode: 'EVT-SOON-SOLDOUT',
      name: 'Soon Sold Out Concert',
      eventDatetime: '2026-12-18T18:00:00.000Z',
      availableSeats: 0,
    });

    const response = await request(app)
      .get('/api/events')
      .set('Authorization', `Bearer ${userToken}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.events).toHaveLength(2);
    expect(response.body.data.events.map((e: { eventCode: string }) => e.eventCode)).toEqual([
      'EVT-SOON-SOLDOUT',
      'EVT-LATER',
    ]);
    expect(response.body.data.events[0].availableSeats).toBe(0);
  });

  it('returns an empty array when no upcoming events exist', async () => {
    insertEvent({
      eventCode: 'EVT-OLD',
      name: 'Old Show',
      eventDatetime: '2026-12-01T10:00:00.000Z',
    });

    const response = await request(app)
      .get('/api/events')
      .set('Authorization', `Bearer ${userToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: { events: [] },
    });
  });

  it('rejects unauthenticated requests with HTTP 401', async () => {
    const response = await request(app).get('/api/events');

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });
});
