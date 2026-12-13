import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createDatabase } from '../src/database';

const TEST_JWT_SECRET = 'test-secret-for-events-create';

function makeToken(userId: number, role: 'USER' | 'ADMIN'): string {
  return jwt.sign({ userId, role }, TEST_JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '24h',
  });
}

describe('POST /api/events', () => {
  let tempDir: string;
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let userToken: string;

  const validPayload = {
    eventCode: '  evt-2026-01  ',
    name: '  Tech Summit 2026  ',
    venue: '  Bengaluru Convention Center  ',
    category: '  Technology  ',
    eventDatetime: '2026-12-25T18:30:00+05:30',
    ticketPrice: 49900,
    availableSeats: 150,
  };

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'events-create-'));
    db = createDatabase(path.join(tempDir, 'test.db'));
    app = createApp({ db, jwtSecret: TEST_JWT_SECRET });
    const adminRes = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Admin User', 'admin@events-create.test', 'hash', 'ADMIN');
    const userRes = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('Normal User', 'user@events-create.test', 'hash', 'USER');
    adminToken = makeToken(Number(adminRes.lastInsertRowid), 'ADMIN');
    userToken = makeToken(Number(userRes.lastInsertRowid), 'USER');
  });

  afterEach(() => {
    if (db.open) {
      db.close();
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('creates an event when requested by an administrator', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(validPayload);

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data.event).toMatchObject({
      eventCode: 'EVT-2026-01',
      name: 'Tech Summit 2026',
      venue: 'Bengaluru Convention Center',
      category: 'Technology',
      eventDatetime: '2026-12-25T13:00:00.000Z',
      ticketPrice: 49900,
      availableSeats: 150,
    });
    expect(typeof response.body.data.event.id).toBe('number');
    expect(typeof response.body.data.event.createdAt).toBe('string');
    expect(typeof response.body.data.event.updatedAt).toBe('string');

    const stored = db
      .prepare('SELECT event_code, ticket_price, available_seats FROM events WHERE id = ?')
      .get(response.body.data.event.id) as {
      event_code: string;
      ticket_price: number;
      available_seats: number;
    };
    expect(stored).toEqual({
      event_code: 'EVT-2026-01',
      ticket_price: 49900,
      available_seats: 150,
    });
  });

  it('allows creating an event with zero available seats and arbitrary category names', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        ...validPayload,
        eventCode: 'EVT-ZERO',
        category: 'Indie Film Screening',
        ticketPrice: 0,
        availableSeats: 0,
      });

    expect(response.status).toBe(201);
    expect(response.body.data.event.ticketPrice).toBe(0);
    expect(response.body.data.event.availableSeats).toBe(0);
    expect(response.body.data.event.category).toBe('Indie Film Screening');
  });

  it('rejects unauthenticated requests with HTTP 401', async () => {
    const response = await request(app).post('/api/events').send(validPayload);

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  it('rejects non-admin users with HTTP 403', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${userToken}`)
      .send(validPayload);

    expect(response.status).toBe(403);
    expect(response.body.success).toBe(false);
  });

  it('rejects duplicate event codes with HTTP 409', async () => {
    const first = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(validPayload);
    expect(first.status).toBe(201);

    const duplicate = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(validPayload);

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.success).toBe(false);
  });

  it('rejects duplicate event codes with different casing with HTTP 409', async () => {
    await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...validPayload, eventCode: 'EVT-CASE-1' });

    const duplicate = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...validPayload, eventCode: 'evt-case-1' });

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.success).toBe(false);
  });

  it('rejects missing required fields and empty strings with HTTP 400', async () => {
    const missingField = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventCode: 'EVT-MISSING',
        name: 'Incomplete',
      });
    expect(missingField.status).toBe(400);

    const emptyString = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        ...validPayload,
        name: '   ',
      });
    expect(emptyString.status).toBe(400);
  });

  it('rejects invalid eventDatetime or datetimes missing explicit timezone with HTTP 400', async () => {
    const missingTz = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        ...validPayload,
        eventDatetime: '2026-12-25T18:30:00',
      });
    expect(missingTz.status).toBe(400);

    const invalidDate = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        ...validPayload,
        eventDatetime: 'not-a-date',
      });
    expect(invalidDate.status).toBe(400);
  });

  it('rejects negative, fractional, or unsafe numeric ticketPrice values with HTTP 400', async () => {
    for (const badPrice of [-1, 99.5, Number.MAX_SAFE_INTEGER + 1]) {
      const response = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...validPayload, ticketPrice: badPrice });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    }
  });

  it('rejects negative or fractional availableSeats values with HTTP 400', async () => {
    for (const badSeats of [-5, 10.5]) {
      const response = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...validPayload, availableSeats: badSeats });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    }
  });

  it('rejects unknown request fields with HTTP 400', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        ...validPayload,
        extraField: 'not-allowed',
      });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
  });
});
