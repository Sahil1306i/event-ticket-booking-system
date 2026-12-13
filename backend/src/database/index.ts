import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { initializeSchema } from './schema';

const DEFAULT_DATABASE_PATH = './data/events.db';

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
    db.pragma('journal_mode = WAL');
  }

  initializeSchema(db);
  return db;
}

export { initializeSchema };
