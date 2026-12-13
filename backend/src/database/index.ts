import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { AppError } from '../models/errors';
import { initializeSchema } from './schema';

const DEFAULT_DATABASE_PATH = './data/events.db';
const SQLITE_BUSY_TIMEOUT_MS = 5000;

export function resolveDatabasePath(customPath?: string): string {
  const configuredPath = customPath ?? process.env.DATABASE_PATH ?? DEFAULT_DATABASE_PATH;
  if (configuredPath === ':memory:') {
    return configuredPath;
  }
  return path.resolve(configuredPath);
}

export function createDatabase(dbPath?: string): Database.Database {
  const resolvedPath = resolveDatabasePath(dbPath);

  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new Database(resolvedPath);
  db.pragma('foreign_keys = ON');
  if (resolvedPath !== ':memory:') {
    db.pragma(`busy_timeout = ${SQLITE_BUSY_TIMEOUT_MS}`);
    db.pragma('journal_mode = WAL');
  }

  initializeSchema(db);
  return db;
}

export function runImmediateTransaction<T>(db: Database.Database, work: () => T): T {
  const tx = db.transaction(work);
  try {
    return tx.immediate();
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      ((error as { code?: unknown }).code === 'SQLITE_BUSY' ||
        (error as { code?: unknown }).code === 'SQLITE_BUSY_SNAPSHOT')
    ) {
      throw new AppError('Database is busy, please try again', 503);
    }
    throw error;
  }
}

export { initializeSchema };
