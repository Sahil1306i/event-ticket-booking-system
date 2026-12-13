import type Database from 'better-sqlite3';
import type { SafeUser } from '../models/user';

export interface AdminSeedInput {
  name?: string | undefined;
  email?: string | undefined;
  password?: string | undefined;
}

export interface AdminSeedResult {
  created: boolean;
  reason: 'created' | 'already_exists';
  user: SafeUser;
}

export async function seedAdmin(
  _db: Database.Database,
  _input: AdminSeedInput
): Promise<AdminSeedResult> {
  throw new Error('Not implemented');
}

export async function seedAdminFromEnv(db: Database.Database): Promise<AdminSeedResult> {
  return seedAdmin(db, {
    name: process.env.ADMIN_NAME,
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  });
}
