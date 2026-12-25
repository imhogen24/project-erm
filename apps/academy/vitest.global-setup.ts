import { createDatabase } from "./db"
import { createDatabaseIfMissing } from "./db/create-database"
import { applyMigrations } from "./db/migrate"
import {
  databaseNameOf,
  maintenanceUrl,
  testWorkers,
  workerDatabaseUrl,
} from "./db/test-workers"
import { testDatabaseUrl } from "./db/testing"

export default async function setup() {
  const url = testDatabaseUrl()

  const server = createDatabase(maintenanceUrl(url))

  try {
    await server.pool.query("SELECT 1")
  } catch {
    await server.pool.end()
    throw new Error(
      "Cannot reach the test database's server. Run `bun run dev:academy` first, or `docker compose up -d --wait`."
    )
  }

  // One copy of the migrated test database per worker, made fresh each run
  // from the test database as a template. CI's server starts with only the
  // ERM's test database, so Academy's is created here when it is missing.
  try {
    await createDatabaseIfMissing(url)
    await applyMigrations(url)

    const template = databaseNameOf(url)

    for (let worker = 1; worker <= testWorkers; worker += 1) {
      const name = databaseNameOf(workerDatabaseUrl(url, worker))

      await server.pool.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`)
      await server.pool.query(
        `CREATE DATABASE "${name}" TEMPLATE "${template}"`
      )
    }
  } finally {
    await server.pool.end()
  }
}
