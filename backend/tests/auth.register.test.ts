import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcrypt';
import type Database from 'better-sqlite3';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createDatabase } from '../src/database';

describe('POST /api/auth/register', () => {
  let tempDir: string;
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'auth-register-'));
    db = createDatabase(path.join(tempDir, 'test.db'));
    app = createApp({ db, jwtSecret: 'test-jwt-secret-key-for-testing' });
  });

  afterEach(() => {
    if (db.open) {
      db.close();
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('registers a user with trimmed name, normalized email, USER role, and hashed password', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: '  Test User  ',
      email: '  Test.User@Example.COM ',
      password: 'Password123',
    });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data.user).toMatchObject({
      name: 'Test User',
      email: 'test.user@example.com',
      role: 'USER',
    });
    expect(typeof response.body.data.user.id).toBe('number');
    expect(typeof response.body.data.user.createdAt).toBe('string');
    expect(response.body.data.user).not.toHaveProperty('password');
    expect(response.body.data.user).not.toHaveProperty('passwordHash');
    expect(response.body.data.user).not.toHaveProperty('password_hash');

    const storedUser = db
      .prepare('SELECT id, name, email, password_hash, role FROM users WHERE email = ?')
      .get('test.user@example.com') as {
      id: number;
      name: string;
      email: string;
      password_hash: string;
      role: string;
    };

    expect(storedUser).toBeDefined();
    expect(storedUser.role).toBe('USER');
    expect(storedUser.password_hash).not.toBe('Password123');
    expect(storedUser.password_hash).toMatch(/^\$2[aby]\$12\$/);
    const matches = await bcrypt.compare('Password123', storedUser.password_hash);
    expect(matches).toBe(true);
  });

  it('rejects duplicate email with HTTP 409', async () => {
    const first = await request(app).post('/api/auth/register').send({
      name: 'First User',
      email: 'user@example.com',
      password: 'Password123',
    });
    expect(first.status).toBe(201);

    const duplicate = await request(app).post('/api/auth/register').send({
      name: 'Second User',
      email: 'user@example.com',
      password: 'Password456',
    });

    expect(duplicate.status).toBe(409);
    expect(duplicate.body).toEqual({
      success: false,
      message: expect.any(String),
    });
  });

  it('rejects case-insensitive duplicate email with HTTP 409', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'First User',
      email: 'alice@example.com',
      password: 'Password123',
    });

    const duplicate = await request(app).post('/api/auth/register').send({
      name: 'Alice Upper',
      email: 'ALICE@Example.COM',
      password: 'Password456',
    });

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.success).toBe(false);
  });

  it('rejects missing required fields with HTTP 400', async () => {
    const response = await request(app).post('/api/auth/register').send({
      email: 'user@example.com',
    });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(typeof response.body.message).toBe('string');
  });

  it('rejects invalid email address with HTTP 400', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: 'Test User',
      email: 'not-an-email',
      password: 'Password123',
    });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
  });

  it('rejects passwords shorter than 8 characters with HTTP 400', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: 'Test User',
      email: 'short@example.com',
      password: 'short',
    });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
  });

  it('rejects passwords exceeding bcrypt 72-byte limit with HTTP 400', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: 'Test User',
      email: 'long@example.com',
      password: 'a'.repeat(73),
    });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
  });

  it('rejects attempts to register with an ADMIN role', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: 'Attacker',
      email: 'attacker@example.com',
      password: 'Password123',
      role: 'ADMIN',
    });

    expect([400, 403]).toContain(response.status);
    expect(response.body.success).toBe(false);

    const row = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get('attacker@example.com');
    expect(row).toBeUndefined();
  });
});
