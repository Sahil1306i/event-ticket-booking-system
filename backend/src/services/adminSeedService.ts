import bcrypt from 'bcrypt';
import type Database from 'better-sqlite3';
import { BCRYPT_SALT_ROUNDS } from '../models/auth';
import { ConflictError, ValidationError } from '../models/errors';
import { toSafeUser, type SafeUser } from '../models/user';
import { UserRepository } from '../repositories/userRepository';
import { registerSchema } from '../validators/authValidator';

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
  db: Database.Database,
  input: AdminSeedInput
): Promise<AdminSeedResult> {
  const parsed = registerSchema.safeParse({
    name: input.name ?? '',
    email: input.email ?? '',
    password: input.password ?? '',
  });

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new ValidationError(firstIssue?.message ?? 'Invalid administrator configuration');
  }

  const userRepository = new UserRepository(db);
  const existingUser = userRepository.findByEmail(parsed.data.email);

  if (existingUser) {
    if (existingUser.role === 'ADMIN') {
      return {
        created: false,
        reason: 'already_exists',
        user: toSafeUser(existingUser),
      };
    }

    throw new ConflictError(
      'Cannot seed administrator: a non-admin user already exists with this email'
    );
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, BCRYPT_SALT_ROUNDS);
  const createdAdmin = userRepository.create({
    name: parsed.data.name,
    email: parsed.data.email,
    passwordHash,
    role: 'ADMIN',
  });

  return {
    created: true,
    reason: 'created',
    user: toSafeUser(createdAdmin),
  };
}

export async function seedAdminFromEnv(db: Database.Database): Promise<AdminSeedResult> {
  return seedAdmin(db, {
    name: process.env.ADMIN_NAME,
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  });
}
