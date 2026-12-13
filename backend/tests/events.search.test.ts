import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createDatabase } from '../src/database';

const TEST_JWT_SECRET = 'test-secret-for-events-search';
const FIXED_NOW = new Date('2026-12-15T12:00:00.000Z');

function makeToken(userId: number, role: 'USER' | 'ADMIN'): string {
  return jwt.sign({ userId, role }, TEST_JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '24h',
  });
}

describe('GET /api/events/search', () => {
  let tempDir: string;
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;
  let userToken: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'events-search-'));
    db = createDatabase(path.join(tempDir, 'test.db'));
    app = createApp({
      db,
      jwtSecret: TEST_JWT_SECRET,
      now: () => FIXED_NOW,
    });
    const userRes = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Normal User', 'user@events-search.test', 'hash', 'USER');
    userToken = makeToken(Number(userRes.lastInsertRowid), 'USER');

    const insert = db.prepare(
      `INSERT INTO events (event_code, name, venue, category, event_datetime, ticket_price, available_seats)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    insert.run('EVT-PAST', 'Rock Past Show', 'Main Stadium', 'Music', '2026-12-10T18:00:00.000Z', 50000, 100);
    insert.run('EVT-1', 'Indie Rock Night', 'Grand Hall Bengaluru', 'Music', '2026-12-20T18:00:00.000Z', 50000, 0);
    insert.run('EVT-2', 'Tech Summit 2026', 'Bengaluru Tech Park', 'Technology', '2026-12-22T09:00:00.000Z', 150000, 80);
    insert.run('EVT-3', 'Community Code Meetup', 'Bengaluru Hub', 'Technology', '2026-12-24T17:00:00.000Z', 0, 40);
    insert.run('EVT-4', '100% Jazz & Blues_Live', 'Blue Note Hall', 'Music', '2026-12-28T20:00:00.000Z', 75000, 30);
  });

  afterEach(() => {
    if (db.open) {
      db.close();
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('searches by name case-insensitively with partial matching and includes sold-out upcoming events', async () => {
    const response = await request(app)
      .get('/api/events/search')
      .query({ name: 'rock' })
      .set('Authorization', `Bearer ${userToken}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.events.map((e: { eventCode: string }) => e.eventCode)).toEqual(['EVT-1']);
  });

  it('searches by venue case-insensitively with partial matching', async () => {
    const response = await request(app)
      .get('/api/events/search')
      .query({ venue: 'BENGALURU' })
      .set('Authorization', `Bearer ${userToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.events.map((e: { eventCode: string }) => e.eventCode)).toEqual([
      'EVT-1',
      'EVT-2',
      'EVT-3',
    ]);
  });

  it('searches by category case-insensitively', async () => {
    const response = await request(app)
      .get('/api/events/search')
      .query({ category: 'technology' })
      .set('Authorization', `Bearer ${userToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.events.map((e: { eventCode: string }) => e.eventCode)).toEqual([
      'EVT-2',
      'EVT-3',
    ]);
  });

  it('searches by date range and excludes past events', async () => {
    const response = await request(app)
      .get('/api/events/search')
      .query({
        startDate: '2026-12-01',
        endDate: '2026-12-22',
      })
      .set('Authorization', `Bearer ${userToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.events.map((e: { eventCode: string }) => e.eventCode)).toEqual([
      'EVT-1',
      'EVT-2',
    ]);
  });

  it('searches by price range including zero as a valid price filter', async () => {
    const freeOnly = await request(app)
      .get('/api/events/search')
      .query({ minPrice: '0', maxPrice: '0' })
      .set('Authorization', `Bearer ${userToken}`);

    expect(freeOnly.status).toBe(200);
    expect(freeOnly.body.data.events.map((e: { eventCode: string }) => e.eventCode)).toEqual(['EVT-3']);

    const midRange = await request(app)
      .get('/api/events/search')
      .query({ minPrice: '50000', maxPrice: '80000' })
      .set('Authorization', `Bearer ${userToken}`);

    expect(midRange.status).toBe(200);
    expect(midRange.body.data.events.map((e: { eventCode: string }) => e.eventCode)).toEqual([
      'EVT-1',
      'EVT-4',
    ]);
  });

  it('combines multiple filters in a single request', async () => {
    const response = await request(app)
      .get('/api/events/search')
      .query({
        name: 'summit',
        venue: 'bengaluru',
        category: 'TECHNOLOGY',
        startDate: '2026-12-20T00:00:00Z',
        endDate: '2026-12-25T00:00:00Z',
        minPrice: '100000',
        maxPrice: '200000',
      })
      .set('Authorization', `Bearer ${userToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.events.map((e: { eventCode: string }) => e.eventCode)).toEqual(['EVT-2']);
  });

  it('returns an empty array when no events match', async () => {
    const response = await request(app)
      .get('/api/events/search')
      .query({ name: 'Nonexistent Orchestra' })
      .set('Authorization', `Bearer ${userToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: { events: [] },
    });
  });

  it('escapes SQL LIKE wildcards and treats SQL injection inputs safely as literal text', async () => {
    const percentSearch = await request(app)
      .get('/api/events/search')
      .query({ name: '100%' })
      .set('Authorization', `Bearer ${userToken}`);

    expect(percentSearch.status).toBe(200);
    expect(percentSearch.body.data.events.map((e: { eventCode: string }) => e.eventCode)).toEqual([
      'EVT-4',
    ]);

    const underscoreSearch = await request(app)
      .get('/api/events/search')
      .query({ name: 'Blues_Live' })
      .set('Authorization', `Bearer ${userToken}`);

    expect(underscoreSearch.status).toBe(200);
    expect(underscoreSearch.body.data.events.map((e: { eventCode: string }) => e.eventCode)).toEqual([
      'EVT-4',
    ]);

    const sqliAttempt = await request(app)
      .get('/api/events/search')
      .query({ name: "' OR 1=1 --" })
      .set('Authorization', `Bearer ${userToken}`);

    expect(sqliAttempt.status).toBe(200);
    expect(sqliAttempt.body.data.events).toEqual([]);
  });

  it('rejects invalid date ranges and malformed date filters with HTTP 400', async () => {
    const invertedRange = await request(app)
      .get('/api/events/search')
      .query({ startDate: '2026-12-25', endDate: '2026-12-20' })
      .set('Authorization', `Bearer ${userToken}`);
    expect(invertedRange.status).toBe(400);

    const invalidDate = await request(app)
      .get('/api/events/search')
      .query({ startDate: 'not-a-date' })
      .set('Authorization', `Bearer ${userToken}`);
    expect(invalidDate.status).toBe(400);
  });

  it('rejects invalid price ranges and invalid price values with HTTP 400', async () => {
    const invertedPrice = await request(app)
      .get('/api/events/search')
      .query({ minPrice: '10000', maxPrice: '5000' })
      .set('Authorization', `Bearer ${userToken}`);
    expect(invertedPrice.status).toBe(400);

    const negativePrice = await request(app)
      .get('/api/events/search')
      .query({ minPrice: '-1' })
      .set('Authorization', `Bearer ${userToken}`);
    expect(negativePrice.status).toBe(400);

    const fractionalPrice = await request(app)
      .get('/api/events/search')
      .query({ maxPrice: '10.5' })
      .set('Authorization', `Bearer ${userToken}`);
    expect(fractionalPrice.status).toBe(400);
  });

  it('rejects unauthenticated requests with HTTP 401', async () => {
    const response = await request(app).get('/api/events/search').query({ name: 'Tech' });

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });
});
