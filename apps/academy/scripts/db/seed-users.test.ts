import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"

import { seed } from "./seed-users"

const database = createTestDatabase()

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

describe("seed", () => {
  it("runs and adds nobody yet", async () => {
    await seed(testDatabaseUrl())

    const { rows } = await database.pool.query("SELECT name FROM people")

    expect(rows).toEqual([{ name: "System" }])
  })

  it("refuses a database that is not local", async () => {
    const remote = new URL(testDatabaseUrl())

    remote.hostname = "db.example.com"

    await expect(seed(remote.toString())).rejects.toThrow(
      "Refusing to seed a database that is not local: db.example.com"
    )
  })
})
