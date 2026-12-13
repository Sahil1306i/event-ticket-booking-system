import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createDatabase } from '../src/database';

const TEST_JWT_SECRET = 'test-secret-for-security-checks';

function makeToken(userId: number, role: 'USER' | 'ADMIN'): string {
  return jwt.sign({ userId, role }, TEST_JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '24h',
  });
}

describe('API security and edge-case handling', () => {
  let tempDir: string;
  let db: Database.Database;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'backend-security-'));
    db = createDatabase(path.join(tempDir, 'test.db'));
  });

  afterEach(() => {
    if (db.open) {
      db.close();
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('sets standard HTTP security headers and hides x-powered-by', async () => {
    const app = createApp({ db, jwtSecret: TEST_JWT_SECRET });

    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.headers['x-powered-by']).toBeUndefined();
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['referrer-policy']).toBe('no-referrer');
  });

  it('allows configured CORS origins and withholds CORS headers from untrusted origins', async () => {
    const app = createApp({
      db,
      jwtSecret: TEST_JWT_SECRET,
      corsOrigin: ['http://localhost:5173'],
    });

    const allowedResponse = await request(app)
      .get('/health')
      .set('Origin', 'http://localhost:5173');

    expect(allowedResponse.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const disallowedResponse = await request(app)
      .get('/health')
      .set('Origin', 'https://evil.example.com');

    expect(disallowedResponse.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns structured JSON 404 for unknown routes', async () => {
    const app = createApp({ db, jwtSecret: TEST_JWT_SECRET });

    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      success: false,
      message: 'Route not found',
    });
  });

  it('returns HTTP 400 for malformed JSON payloads and HTTP 413 for oversized payloads', async () => {
    const app = createApp({ db, jwtSecret: TEST_JWT_SECRET });

    const malformed = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "bad"');

    expect(malformed.status).toBe(400);
    expect(malformed.body).toEqual({
      success: false,
      message: 'Invalid JSON payload',
    });

    const oversized = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'A'.repeat(150_000),
        email: 'big@example.com',
        password: 'Password123!',
      });

    expect(oversized.status).toBe(413);
    expect(oversized.body).toEqual({
      success: false,
      message: 'Request payload is too large',
    });
  });

  it('rate limits repeated requests to authentication endpoints with HTTP 429', async () => {
    const app = createApp({
      db,
      jwtSecret: TEST_JWT_SECRET,
      authRateLimit: {
        windowMs: 60_000,
        maxRequests: 3,
      },
    });

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const response = await request(app).post('/api/auth/login').send({
        email: 'missing@example.com',
        password: 'Password123',
      });
      expect(response.status).toBe(401);
    }

    const blockedResponse = await request(app).post('/api/auth/login').send({
      email: 'missing@example.com',
      password: 'Password123',
    });

    expect(blockedResponse.status).toBe(429);
    expect(blockedResponse.headers['retry-after']).toBeDefined();
    expect(blockedResponse.body).toEqual({
      success: false,
      message: expect.stringContaining('Too many'),
    });
  });

  it('rejects valid JWTs referencing deleted or nonexistent users with HTTP 401 and leaves inventory unchanged', async () => {
    const app = createApp({ db, jwtSecret: TEST_JWT_SECRET });

    const eventRes = db
      .prepare(
        `INSERT INTO events (event_code, name, venue, category, event_datetime, ticket_price, available_seats)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run('EVT-SEC-1', 'Security Summit', 'Hall A', 'Technology', '2026-12-30T18:00:00.000Z', 50000, 10);
    const eventId = Number(eventRes.lastInsertRowid);

    const ghostToken = makeToken(99999, 'USER');

    const eventsResponse = await request(app)
      .get('/api/events')
      .set('Authorization', `Bearer ${ghostToken}`);
    expect(eventsResponse.status).toBe(401);

    const bookingsResponse = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${ghostToken}`);
    expect(bookingsResponse.status).toBe(401);

    const bookResponse = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${ghostToken}`)
      .send({ tickets: 2 });
    expect(bookResponse.status).toBe(401);

    const updatedEvent = db
      .prepare('SELECT available_seats FROM events WHERE id = ?')
      .get(eventId) as { available_seats: number };
    expect(updatedEvent.available_seats).toBe(10);
  });
});
