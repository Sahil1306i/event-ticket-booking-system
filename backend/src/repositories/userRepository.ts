import type Database from 'better-sqlite3';
import { ConflictError } from '../models/errors';
import type { User, UserRole } from '../models/user';

interface UserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  created_at: string;
}

export interface CreateUserInput {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
}

function mapUserRow(row: UserRow): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
    createdAt: row.created_at,
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'SQLITE_CONSTRAINT_UNIQUE'
  );
}

export class UserRepository {
  constructor(private readonly db: Database.Database) {}

  create(input: CreateUserInput): User {
    try {
      const result = this.db
        .prepare(
          `INSERT INTO users (name, email, password_hash, role)
           VALUES (?, ?, ?, ?)`
        )
        .run(input.name, input.email, input.passwordHash, input.role);

      const createdUser = this.findById(Number(result.lastInsertRowid));
      if (!createdUser) {
        throw new Error('Failed to retrieve newly created user');
      }

      return createdUser;
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictError('Email is already registered');
      }
      throw error;
    }
  }

  findByEmail(email: string): User | null {
    const row = this.db
      .prepare(
        `SELECT id, name, email, password_hash, role, created_at
         FROM users
         WHERE email = ?`
      )
      .get(email) as UserRow | undefined;

    return row ? mapUserRow(row) : null;
  }

  findById(id: number): User | null {
    const row = this.db
      .prepare(
        `SELECT id, name, email, password_hash, role, created_at
         FROM users
         WHERE id = ?`
      )
      .get(id) as UserRow | undefined;

    return row ? mapUserRow(row) : null;
  }
}
