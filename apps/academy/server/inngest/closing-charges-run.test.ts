import { InngestTestEngine } from "@inngest/test"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { Database } from "@/db"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { createFakeProvider } from "@/server/payments/fake"

import { createClosingChargesRun } from "./closing-charges-run"
import { functions } from "./functions"

const database = createTestDatabase()

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

const execute = (from: () => Database) =>
  new InngestTestEngine({
    function: createClosingChargesRun({
      database: from,
      provider: createFakeProvider,
    }),
  }).execute()

// What the run does is in server/closing-fee/closing-fee.test.ts.
describe("closing-charges-run", () => {
  it("is served, runs every hour, one run at a time, and is tried again three times", () => {
    const served = functions.find((fn) => fn.id() === "closing-charges-run")

    expect(served?.opts).toMatchObject({
      triggers: [{ cron: "30 * * * *" }],
      concurrency: { limit: 1 },
      retries: 3,
    })
  })

  it("answers with its counts and the ids that failed", async () => {
    const { result, error } = await execute(() => database)

    expect(error).toBeUndefined()
    expect(result).toEqual({
      paid: 0,
      expired: 0,
      refunded: 0,
      refundsFailed: 0,
      reminded: 0,
      planNotices: 0,
      failed: [],
    })
  })

  it("fails with an error that quotes nobody", async () => {
    const { error } = await execute(() => {
      throw new Error("Could not read fee.third@university.example")
    })

    expect(error).toMatchObject({
      message: "Asking about closing fee payments failed",
    })
  })
})
