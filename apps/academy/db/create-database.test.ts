import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { createDatabaseIfMissing } from "./create-database"
import { createDatabase } from "./index"
import { databaseNameOf, maintenanceUrl } from "./test-workers"
import { testDatabaseUrl } from "./testing"

const url = new URL(testDatabaseUrl())

url.pathname = `${url.pathname}_missing`

const missing = url.toString()

const server = createDatabase(maintenanceUrl(missing))

// pool.end() answers before its connections have closed. WITH (FORCE) would
// kill one still closing, an error nobody catches; without it Postgres waits
// for them to leave.
async function drop() {
  await server.pool.query(
    `DROP DATABASE IF EXISTS "${databaseNameOf(missing)}"`
  )
}

beforeEach(drop)

afterAll(async () => {
  await drop()
  await server.pool.end()
})

// A computer that already ran the ERM has a Postgres volume from before
// Academy, so its databases are not there.
describe("createDatabaseIfMissing", () => {
  it("creates a database the server does not have", async () => {
    expect(await createDatabaseIfMissing(missing)).toBe(true)

    const database = createDatabase(missing)

    const { rows } = await database.pool.query<{ name: string }>(
      "SELECT current_database() AS name"
    )

    await database.pool.end()

    expect(rows[0]!.name).toBe(databaseNameOf(missing))
  })

  it("leaves a database that is there as it is", async () => {
    await createDatabaseIfMissing(missing)

    const database = createDatabase(missing)

    await database.pool.query("CREATE TABLE kept (id int)")

    expect(await createDatabaseIfMissing(missing)).toBe(false)

    const { rows } = await database.pool.query<{ kept: string | null }>(
      "SELECT to_regclass('kept') AS kept"
    )

    await database.pool.end()

    expect(rows[0]!.kept).toBe("kept")
  })

  it("refuses a server that is not on this computer", async () => {
    await expect(
      createDatabaseIfMissing("postgres://db.example.com:5432/academy_dev")
    ).rejects.toThrow(/not local: db\.example\.com/)
  })
})
