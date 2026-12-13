import 'dotenv/config';
import { createDatabase } from '../database';
import { seedAdminFromEnv } from '../services/adminSeedService';

async function main(): Promise<void> {
  const db = createDatabase();

  try {
    const result = await seedAdminFromEnv(db);
    if (result.created) {
      console.log(`Administrator created: ${result.user.email}`);
    } else {
      console.log(`Administrator already exists: ${result.user.email}`);
    }
  } finally {
    db.close();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Failed to seed administrator';
  console.error(message);
  process.exitCode = 1;
});
