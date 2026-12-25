import { readFileSync } from "node:fs"

import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { z } from "zod"

import { createDatabaseIfMissing } from "./create-database"
import { createDatabase, type Database } from "./index"
import { applyMigrations } from "./migrate"
import { databaseNameOf, maintenanceUrl } from "./test-workers"
import { testDatabaseUrl } from "./testing"

// A database of this file's own, made empty as on a new computer.
const url = new URL(testDatabaseUrl())

url.pathname = `${url.pathname}_empty`

const empty = url.toString()

const server = createDatabase(maintenanceUrl(empty))

let database: Database

// pool.end() answers before its connections have closed. WITH (FORCE) would
// kill one still closing, an error nobody catches; without it Postgres waits
// for them to leave.
function drop() {
  return server.pool.query(`DROP DATABASE IF EXISTS "${databaseNameOf(empty)}"`)
}

async function schemas() {
  const { rows } = await database.pool.query<{ name: string }>(
    "SELECT nspname AS name FROM pg_namespace WHERE nspname LIKE '%migrations' OR nspname = 'drizzle'"
  )

  return rows.map((row) => row.name)
}

beforeAll(async () => {
  await drop()
  await createDatabaseIfMissing(empty)
  await applyMigrations(empty)
  database = createDatabase(empty)
})

afterAll(async () => {
  await database.pool.end()
  await drop()
  await server.pool.end()
})

describe("Academy's migrations on an empty database", () => {
  it("make the reserved System person, and nobody else", async () => {
    const { rows } = await database.pool.query(
      "SELECT id, name, email FROM people"
    )

    expect(rows).toEqual([
      {
        id: "00000000-0000-4000-8000-000000000001",
        name: "System",
        email: "system@erm.invalid",
      },
    ])
  })

  it("keep their history in academy_migrations only, one row per migration", async () => {
    const journal = z
      .object({ entries: z.array(z.unknown()) })
      .parse(
        JSON.parse(readFileSync("./db/migrations/meta/_journal.json", "utf8"))
      )

    const { rows } = await database.pool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM academy_migrations.__drizzle_migrations"
    )

    expect(rows[0]!.count).toBe(journal.entries.length)
    expect(await schemas()).toEqual(["academy_migrations"])
  })

  it("change nothing when applied again", async () => {
    await expect(applyMigrations(empty)).resolves.toBeUndefined()

    const { rows } = await database.pool.query("SELECT 1 FROM people")

    expect(rows).toHaveLength(1)
  })
})
