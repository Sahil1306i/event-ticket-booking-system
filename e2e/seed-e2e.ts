import fs from 'node:fs';
import path from 'node:path';
import { createDatabase } from '../backend/src/database';
import { BookingRepository } from '../backend/src/repositories/bookingRepository';
import { EventRepository } from '../backend/src/repositories/eventRepository';
import { UserRepository } from '../backend/src/repositories/userRepository';
import { seedAdmin } from '../backend/src/services/adminSeedService';
import { AuthService } from '../backend/src/services/authService';
import { seedDemoData } from '../backend/src/services/demoSeedService';

function futureIso(daysAhead: number, hourUtc = 14): string {
  const date = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  date.setUTCHours(hourUtc, 0, 0, 0);
  return date.toISOString();
}

async function main() {
  const dbPath = path.resolve(process.cwd(), process.env.DATABASE_PATH ?? './data/e2e-test.db');

  for (const suffix of ['', '-wal', '-shm']) {
    const file = `${dbPath}${suffix}`;
    if (fs.existsSync(file)) {
      fs.rmSync(file, { force: true });
    }
  }

  const db = createDatabase(dbPath);
  try {
    await seedAdmin(db, {
      name: 'E2E Admin',
      email: 'admin@evently.test',
      password: 'AdminPass123!',
    });

    const userRepository = new UserRepository(db);
    const authService = new AuthService(
      userRepository,
      process.env.JWT_SECRET ?? 'e2e-test-jwt-secret-key-do-not-use-in-prod'
    );

    await authService.register({
      name: 'Alice Tester',
      email: 'alice@evently.test',
      password: 'AlicePass123!',
    });

    const bob = await authService.register({
      name: 'Bob Tester',
      email: 'bob@evently.test',
      password: 'BobPass123!',
    });

    await seedDemoData(db);

    const eventRepository = new EventRepository(db);
    const bookingRepository = new BookingRepository(db);

    eventRepository.create({
      eventCode: 'E2E-SOLDOUT',
      name: 'E2E Sold Out Show',
      venue: 'Cubbon Arena, Bengaluru',
      category: 'Music',
      eventDatetime: futureIso(10, 15),
      ticketPrice: 50000,
      availableSeats: 0,
    });

    eventRepository.create({
      eventCode: 'E2E-LIMITED',
      name: 'E2E Limited Seats Concert',
      venue: 'Phoenix Arena, Bengaluru',
      category: 'Music',
      eventDatetime: futureIso(11, 16),
      ticketPrice: 120000,
      availableSeats: 3,
    });

    const workshop = eventRepository.create({
      eventCode: 'E2E-BOOKABLE',
      name: 'E2E Tech Workshop',
      venue: 'Indiranagar Hub, Bengaluru',
      category: 'Workshops',
      eventDatetime: futureIso(12, 11),
      ticketPrice: 99900,
      availableSeats: 25,
    });

    bookingRepository.create({
      userId: bob.id,
      eventId: workshop.id,
      tickets: 2,
      totalPrice: workshop.ticketPrice * 2,
      bookedAt: new Date().toISOString(),
      status: 'CONFIRMED',
    });

    console.log(`[e2e-seed] Database initialized and seeded at ${dbPath}`);
  } finally {
    db.close();
  }
}

main().catch((error: unknown) => {
  console.error('[e2e-seed] Failed to seed E2E database:', error);
  process.exit(1);
});
