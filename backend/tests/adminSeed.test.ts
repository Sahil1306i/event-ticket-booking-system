import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcrypt';
import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase } from '../src/database';
import { ConflictError, ValidationError } from '../src/models/errors';
import { UserRepository } from '../src/repositories/userRepository';
import { seedAdmin, seedAdminFromEnv } from '../src/services/adminSeedService';

describe('Admin seed service', () => {
  let tempDir: string;
  let db: Database.Database;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'admin-seed-'));
    db = createDatabase(path.join(tempDir, 'test.db'));
  });

  afterEach(() => {
    if (db.open) {
      db.close();
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
    delete process.env.ADMIN_NAME;
    delete process.env.ADMIN_EMAIL;
    delete process.env.ADMIN_PASSWORD;
  });

  it('creates an ADMIN user with normalized email and bcrypt-hashed password', async () => {
    const result = await seedAdmin(db, {
      name: '  System Admin  ',
      email: '  Admin@Example.COM ',
      password: 'AdminPassword123',
    });

    expect(result.created).toBe(true);
    expect(result.reason).toBe('created');
    expect(result.user).toMatchObject({
      name: 'System Admin',
      email: 'admin@example.com',
      role: 'ADMIN',
    });

    const userRepo = new UserRepository(db);
    const stored = userRepo.findByEmail('admin@example.com');
    expect(stored).not.toBeNull();
    expect(stored?.role).toBe('ADMIN');
    expect(stored?.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    expect(await bcrypt.compare('AdminPassword123', stored!.passwordHash)).toBe(true);
  });

  it('is safe to execute repeatedly and does not overwrite an existing admin password', async () => {
    const first = await seedAdmin(db, {
      name: 'System Admin',
      email: 'admin@example.com',
      password: 'InitialAdminPassword123',
    });
    expect(first.created).toBe(true);

    const second = await seedAdmin(db, {
      name: 'System Admin',
      email: 'ADMIN@example.com',
      password: 'DifferentPassword456',
    });

    expect(second.created).toBe(false);
    expect(second.reason).toBe('already_exists');
    expect(second.user.email).toBe('admin@example.com');
    expect(second.user.role).toBe('ADMIN');

    const userRepo = new UserRepository(db);
    const stored = userRepo.findByEmail('admin@example.com');
    expect(await bcrypt.compare('InitialAdminPassword123', stored!.passwordHash)).toBe(true);
    expect(await bcrypt.compare('DifferentPassword456', stored!.passwordHash)).toBe(false);
  });

  it('refuses to silently promote an existing normal USER with the same email', async () => {
    const userRepo = new UserRepository(db);
    const originalHash = await bcrypt.hash('UserPassword123', 12);
    userRepo.create({
      name: 'Normal User',
      email: 'normal@example.com',
      passwordHash: originalHash,
      role: 'USER',
    });

    await expect(
      seedAdmin(db, {
        name: 'Admin Override',
        email: 'normal@example.com',
        password: 'AdminPassword123',
      })
    ).rejects.toBeInstanceOf(ConflictError);

    const stored = userRepo.findByEmail('normal@example.com');
    expect(stored?.role).toBe('USER');
    expect(stored?.passwordHash).toBe(originalHash);
  });

  it('rejects missing or invalid admin seed configuration', async () => {
    await expect(
      seedAdmin(db, { name: '', email: 'admin@example.com', password: 'AdminPassword123' })
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      seedAdmin(db, { name: 'Admin', email: 'not-an-email', password: 'AdminPassword123' })
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      seedAdmin(db, { name: 'Admin', email: 'admin@example.com', password: 'short' })
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('reads administrator details from environment variables via seedAdminFromEnv', async () => {
    process.env.ADMIN_NAME = 'Env Admin';
    process.env.ADMIN_EMAIL = 'env.admin@example.com';
    process.env.ADMIN_PASSWORD = 'EnvAdminPassword123';

    const result = await seedAdminFromEnv(db);

    expect(result.created).toBe(true);
    expect(result.user.email).toBe('env.admin@example.com');
    expect(result.user.role).toBe('ADMIN');
  });
});
