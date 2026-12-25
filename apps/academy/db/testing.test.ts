import { afterAll, afterEach, describe, expect, it, vi } from "vitest"

import { createTestDatabase, testDatabaseUrl } from "./testing"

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
