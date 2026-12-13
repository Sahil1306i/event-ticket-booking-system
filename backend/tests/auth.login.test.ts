import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createDatabase } from '../src/database';

const TEST_JWT_SECRET = 'super-secret-jwt-key-for-login-tests';

describe('POST /api/auth/login', () => {
  let tempDir: string;
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'auth-login-'));
    db = createDatabase(path.join(tempDir, 'test.db'));
    app = createApp({ db, jwtSecret: TEST_JWT_SECRET });

    await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password123',
    });
  });

  afterEach(() => {
    if (db.open) {
      db.close();
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
    delete process.env.JWT_SECRET;
  });

  it('logs in with valid credentials and returns signed JWT with userId, role, and 24h expiration', async () => {
    const response = await request(app).post('/api/auth/login').send({
      email: '  ALICE@Example.com ',
      password: 'Password123',
    });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(typeof response.body.data.token).toBe('string');
    expect(response.body.data.user).toMatchObject({
      name: 'Alice',
      email: 'alice@example.com',
      role: 'USER',
    });
    expect(response.body.data.user).not.toHaveProperty('passwordHash');
    expect(response.body.data.user).not.toHaveProperty('password_hash');

    const decoded = jwt.verify(response.body.data.token, TEST_JWT_SECRET, {
      algorithms: ['HS256'],
    }) as jwt.JwtPayload;

    expect(decoded.userId).toBe(response.body.data.user.id);
    expect(decoded.role).toBe('USER');
    expect(typeof decoded.iat).toBe('number');
    expect(typeof decoded.exp).toBe('number');
    expect((decoded.exp as number) - (decoded.iat as number)).toBe(24 * 60 * 60);

    expect(() =>
      jwt.verify(response.body.data.token, 'wrong-secret', { algorithms: ['HS256'] })
    ).toThrow();
  });

  it('returns HTTP 401 with generic error message for incorrect password', async () => {
    const response = await request(app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'WrongPassword123',
    });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      success: false,
      message: 'Invalid email or password',
    });
  });

  it('returns HTTP 401 with identical generic error message for unknown user', async () => {
    const response = await request(app).post('/api/auth/login').send({
      email: 'unknown@example.com',
      password: 'Password123',
    });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      success: false,
      message: 'Invalid email or password',
    });
  });

  it('returns HTTP 400 when email or password is missing or invalid', async () => {
    const missingPassword = await request(app).post('/api/auth/login').send({
      email: 'alice@example.com',
    });
    expect(missingPassword.status).toBe(400);
    expect(missingPassword.body.success).toBe(false);

    const invalidEmail = await request(app).post('/api/auth/login').send({
      email: 'not-an-email',
      password: 'Password123',
    });
    expect(invalidEmail.status).toBe(400);
    expect(invalidEmail.body.success).toBe(false);
  });

  it('fails explicitly when JWT_SECRET is missing instead of using a fallback secret', async () => {
    delete process.env.JWT_SECRET;
    const appWithoutSecret = createApp({ db });

    const response = await request(appWithoutSecret).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'Password123',
    });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      success: false,
      message: 'Internal server error',
    });
  });
});
