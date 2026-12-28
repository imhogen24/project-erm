import { InngestTestEngine } from "@inngest/test"
import { createFakeTransport } from "@imhogen/engine/email"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { Database } from "@/db"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"

import { functions } from "./functions"
import { createWaitingReminderRun } from "./waiting-reminder-run"

const database = createTestDatabase()

const PERSON = "visiting.lecturer@university.example"

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

const execute = (from: () => Database) =>
  new InngestTestEngine({
    function: createWaitingReminderRun({
      database: from,
      transport: createFakeTransport(),
      now: () => new Date("2027-01-06T09:00:00Z"),
    }),
  }).execute()

// What the run does is in server/supervisors/follow-up-waits.test.ts.
describe("waiting-reminder-run", () => {
  it("is served beside the other, runs every hour, one run at a time, and is tried again three times", () => {
    const served = functions.find((fn) => fn.id() === "waiting-reminder-run")

    expect(functions.map((fn) => fn.id())).toContain("supervisor-reminder-run")
    expect(served?.opts).toMatchObject({
      triggers: [{ cron: "0 * * * *" }],
      concurrency: { limit: 1 },
      retries: 3,
    })
  })

  it("answers with its counts and the ids that failed", async () => {
    const { result, error } = await execute(() => database)

    expect(error).toBeUndefined()
    expect(result).toEqual({
      supervisorsReminded: 0,
      teamsTold: 0,
      contactsReminded: 0,
      sentToImhogen: 0,
      chosenReminded: 0,
      unanswered: 0,
      failed: [],
    })
  })

  it("fails with an error that quotes nobody", async () => {
    const { error } = await execute(() => {
      throw new Error(`Could not read ${PERSON}`)
    })

    expect(error).toMatchObject({ message: "The waiting reminders failed" })
    expect(JSON.stringify(error)).not.toContain(PERSON)
  })
})
