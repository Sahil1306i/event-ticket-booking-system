import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase } from '../src/database';
import { seedDemoData } from '../src/services/demoSeedService';

describe('Demo data seed service', () => {
  let tempDir: string;
  let db: Database.Database;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-seed-'));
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

  it('seeds diverse future fictional events including a sold-out event and preserves inventory on re-run', async () => {
    const fixedNow = new Date('2026-12-13T10:00:00.000Z');
    const firstRun = await seedDemoData(db, () => fixedNow);

    expect(firstRun.createdEvents).toHaveLength(11);
    expect(firstRun.skippedEventCodes).toHaveLength(0);
    expect(firstRun.createdEvents.some((e) => e.availableSeats === 0)).toBe(true);
    expect(firstRun.createdEvents.some((e) => e.ticketPrice === 0)).toBe(true);

    const categories = new Set(firstRun.createdEvents.map((e) => e.category));
    expect(categories).toEqual(
      new Set(['Music', 'Technology', 'Sports', 'Theatre', 'Workshops', 'Business'])
    );

    // Simulate booking deducting 5 seats on DEMO-MUS-01
    db.prepare("UPDATE events SET available_seats = available_seats - 5 WHERE event_code = 'DEMO-MUS-01'").run();

    const secondRun = await seedDemoData(db, () => fixedNow);
    expect(secondRun.createdEvents).toHaveLength(0);
    expect(secondRun.skippedEventCodes).toHaveLength(11);

    const musicRow = db
      .prepare("SELECT available_seats FROM events WHERE event_code = 'DEMO-MUS-01'")
      .get() as { available_seats: number };
    expect(musicRow.available_seats).toBe(60);
  });

  it('reuses admin seed when admin environment variables are configured', async () => {
    process.env.ADMIN_NAME = 'Demo Admin';
    process.env.ADMIN_EMAIL = 'demo.admin@example.com';
    process.env.ADMIN_PASSWORD = 'DemoAdminPassword123';

    const result = await seedDemoData(db);
    expect(result.adminResult?.created).toBe(true);
    expect(result.adminResult?.user.role).toBe('ADMIN');
  });
});
