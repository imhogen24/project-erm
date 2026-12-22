import { existsSync } from "node:fs"

import { migrate } from "drizzle-orm/node-postgres/migrator"

import { createDatabase } from "./db"
import { migrationsSchema, migrationsTable } from "./db/migration-history"
import {
  databaseNameOf,
  maintenanceUrl,
  testWorkers,
  workerDatabaseUrl,
} from "./db/test-workers"
import { createLocalWebsiteTables } from "./db/website/local"

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL

  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL is not set. Run tests with `bun run test`."
    )
  }

  const database = createDatabase(url)

  try {
    await database.pool.query("SELECT 1")
  } catch {
    await database.pool.end()
    throw new Error(
      "Cannot reach the test database. Run `bun dev` first, or `docker compose up -d --wait`."
    )
  }

  if (existsSync("./db/migrations")) {
    await migrate(database, {
      migrationsFolder: "./db/migrations",
      migrationsSchema,
      migrationsTable,
    })
  }

  // The website owns these in production. Tests get local copies to read.
  await createLocalWebsiteTables(database)

  await database.pool.end()

  // One copy of the migrated test database per worker, made fresh each run
  // from the test database as a template.
  const server = createDatabase(maintenanceUrl(url))
  const template = databaseNameOf(url)

  try {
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
