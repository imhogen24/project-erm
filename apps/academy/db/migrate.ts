import { migrate } from "drizzle-orm/node-postgres/migrator"

import { createDatabase } from "./index"
import { migrationsSchema, migrationsTable } from "./migration-history"

// Applies the migrations a database does not have yet. Commands and tests run
// in the app's folder, so the path starts there.
export async function applyMigrations(url: string) {
  const database = createDatabase(url)

  try {
    await migrate(database, {
      migrationsFolder: "./db/migrations",
      migrationsSchema,
      migrationsTable,
    })
  } finally {
    await database.pool.end()
  }
}
