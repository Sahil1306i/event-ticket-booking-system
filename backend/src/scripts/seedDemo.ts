import 'dotenv/config';
import { createDatabase } from '../database';
import { seedDemoData } from '../services/demoSeedService';

async function main(): Promise<void> {
  const db = createDatabase();

  try {
    const result = await seedDemoData(db);
    if (result.adminResult) {
      const action = result.adminResult.created ? 'created' : 'already exists';
      console.log(`Administrator ${action}: ${result.adminResult.user.email}`);
    } else {
      console.log('Administrator seed skipped (ADMIN_NAME/ADMIN_EMAIL/ADMIN_PASSWORD not set).');
    }

    console.log(
      `Demo events seeded: ${result.createdEvents.length} created, ${result.skippedEventCodes.length} already existed.`
    );
  } finally {
    db.close();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Failed to seed demo data';
  console.error(message);
  process.exitCode = 1;
});
