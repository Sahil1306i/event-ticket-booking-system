import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createDatabase } from '../src/database';

const TEST_JWT_SECRET = 'test-secret-for-events-delete';

function makeToken(userId: number, role: 'USER' | 'ADMIN'): string {
  return jwt.sign({ userId, role }, TEST_JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '24h',
  });
}

describe('DELETE /api/events/:id', () => {
  let tempDir: string;
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let userToken: string;
  let eventId: number;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'events-delete-'));
    db = createDatabase(path.join(tempDir, 'test.db'));
    app = createApp({ db, jwtSecret: TEST_JWT_SECRET });
    const adminRes = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Admin User', 'admin@events-delete.test', 'hash', 'ADMIN');
    const userRes = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Normal User', 'user@events-delete.test', 'hash', 'USER');
    adminToken = makeToken(Number(adminRes.lastInsertRowid), 'ADMIN');
    userToken = makeToken(Number(userRes.lastInsertRowid), 'USER');

    const result = db
      .prepare(
        `INSERT INTO events (event_code, name, venue, category, event_datetime, ticket_price, available_seats)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'EVT-DEL-1',
        'Deletable Concert',
        'Main Hall',
        'Music',
        '2026-12-25T18:00:00.000Z',
        50000,
        100
      );
    eventId = Number(result.lastInsertRowid);
  });

  afterEach(() => {
    if (db.open) {
      db.close();
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function insertBookingFixture(targetEventId: number, status: 'CONFIRMED' | 'CANCELLED') {
    const userRes = db
      .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
      .run('Booker', `booker-${Date.now()}-${Math.random()}@example.com`, 'hash');

    db.prepare(
      'INSERT INTO bookings (user_id, event_id, tickets, total_price, status) VALUES (?, ?, ?, ?, ?)'
    ).run(userRes.lastInsertRowid, targetEventId, 1, 50000, status);
  }

  it('deletes an unbooked event and returns HTTP 204', async () => {
    const response = await request(app)
      .delete(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(response.status).toBe(204);
    expect(response.text).toBe('');

    const row = db.prepare('SELECT id FROM events WHERE id = ?').get(eventId);
    expect(row).toBeUndefined();
  });

  it('returns HTTP 404 for a nonexistent event', async () => {
    const response = await request(app)
      .delete('/api/events/99999')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      success: false,
      message: expect.any(String),
    });
  });

  it('rejects invalid event IDs with HTTP 400', async () => {
    for (const badId of ['abc', '0', '-1']) {
      const response = await request(app)
        .delete(`/api/events/${badId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    }
  });

  it('rejects normal users with HTTP 403 and unauthenticated requests with HTTP 401', async () => {
    const unauth = await request(app).delete(`/api/events/${eventId}`);
    expect(unauth.status).toBe(401);

    const forbidden = await request(app)
      .delete(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(forbidden.status).toBe(403);
  });

  it('rejects deletion with HTTP 409 when confirmed bookings exist', async () => {
    insertBookingFixture(eventId, 'CONFIRMED');

    const response = await request(app)
      .delete(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(response.status).toBe(409);
    expect(response.body.success).toBe(false);

    const row = db.prepare('SELECT id FROM events WHERE id = ?').get(eventId);
    expect(row).toBeDefined();
  });

  it('rejects deletion with HTTP 409 when cancelled bookings exist to preserve booking history', async () => {
    insertBookingFixture(eventId, 'CANCELLED');

    const response = await request(app)
      .delete(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(response.status).toBe(409);
    expect(response.body.success).toBe(false);

    const row = db.prepare('SELECT id FROM events WHERE id = ?').get(eventId);
    expect(row).toBeDefined();
  });
});
