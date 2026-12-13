import { connectToDatabase, disconnectFromDatabase, ensureIndexes } from '../db/connection';
import { parseAdminSeedConfig, seedAdmin } from '../modules/users/admin-seed';

/**
 * Creates the admin account from ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD (`npm run seed:admin`).
 * Runs separately from the API server. Prints only the outcome and the admin's email: never the
 * password, its hash or the connection string.
 */
async function main(): Promise<void> {
  const { mongodbUri, admin } = parseAdminSeedConfig(process.env);

  await connectToDatabase(mongodbUri);
  try {
    // On a fresh database the unique email index must exist before anything is inserted.
    await ensureIndexes();
    const outcome = await seedAdmin(admin);
    console.log(
      outcome === 'created'
        ? `Admin account created for ${admin.email}`
        : `Admin account for ${admin.email} already exists; nothing was changed`,
    );
  } finally {
    await disconnectFromDatabase();
  }
}

main().catch((error: unknown) => {
  console.error(`Admin seeding failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
