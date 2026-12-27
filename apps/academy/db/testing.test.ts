import { afterAll, afterEach, describe, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  startOf,
  testDatabaseUrl,
} from "./testing"

const database = createTestDatabase()

afterEach(() => {
  vi.unstubAllEnvs()
})

afterAll(async () => {
  await database.pool.end()
})

describe("test database", () => {
  it("is this worker's own copy of academy_test", async () => {
    const { rows } = await database.pool.query<{ name: string }>(
      "SELECT current_database() AS name"
    )

    expect(rows[0]?.name).toBe(
      `academy_test_w${process.env.VITEST_POOL_ID ?? "1"}`
    )
  })

  it("is never the one TEST_DATABASE_URL names, which in CI is the ERM's", () => {
    vi.stubEnv("TEST_DATABASE_URL", "postgres://localhost:5433/erm_test")
    vi.stubEnv("ACADEMY_TEST_DATABASE_URL", "")

    expect(() => testDatabaseUrl()).toThrow(
      "ACADEMY_TEST_DATABASE_URL is not set"
    )
  })
})

describe("what tests start from", () => {
  const rowsOf = async (table: string) =>
    (await database.pool.query(`SELECT * FROM ${table} ORDER BY id`)).rows

  it("is built once, and put back as it was after what a test did", async () => {
    let built = 0

    const start = startOf(database, async () => {
      built += 1
      await resetTestData(database)
      await restoreSystemPerson(database)
      // A workspace, and its line in a log that nothing may be taken out of.
      await database.pool.query(`
        INSERT INTO people (name, email) VALUES ('Ama', 'ama@example.com');
        INSERT INTO workspaces (name, created_by)
          SELECT 'Capstone', id FROM people WHERE name = 'Ama';
        INSERT INTO workspace_log (workspace_id, actor_id, action)
          SELECT id, created_by, (enum_range(NULL::workspace_action))[1] FROM workspaces;
      `)

      return { people: (await rowsOf("people")).length }
    })

    const first = await start()

    const kept = async () => [
      await rowsOf("people"),
      await rowsOf("workspaces"),
      await rowsOf("workspace_log"),
    ]

    const before = await kept()

    first.people = 0
    await database.pool.query("UPDATE people SET name = 'Esi'")
    await database.pool.query(
      "INSERT INTO people (name, email) VALUES ('Yaw', 'yaw@example.com')"
    )

    expect(await start()).toEqual({ people: 2 })
    expect(await kept()).toEqual(before)
    expect(before[2]).toHaveLength(1)
    expect(built).toBe(1)
  })
})
