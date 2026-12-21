import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { closeDb, getDb } from './index.ts';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_FOLDER = path.resolve(CURRENT_DIR, '../../drizzle');

export async function runMigrations(): Promise<void> {
  const db = getDb();
  try {
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    console.info('[db] PostgreSQL migrations applied successfully.');
  } finally {
    await closeDb();
  }
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  runMigrations().catch((err: unknown) => {
    const errName = err instanceof Error ? err.name : 'MigrationError';
    console.error(`[db] Migration failed (${errName}).`);
    process.exitCode = 1;
  });
}
