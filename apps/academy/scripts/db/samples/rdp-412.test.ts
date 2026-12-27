import { afterAll, beforeAll, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { dayIn, DEFAULT_ZONE } from "@/lib/minutes/meeting-time"
import { readInbox } from "@/server/inbox/read-inbox"

import { withSamples } from "../all-samples"
import { daysAfter } from "../seed-minutes"
import { seed } from "../seed-users"
import { returnedPeeler } from "./rdp-412"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([returnedPeeler])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function inboxFor(email: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    "SELECT id FROM people WHERE email = $1",
    [email]
  )

  return readInbox({ ctx: { database, actor: rows[0]!.id } })
}

const lead = () => inboxFor("returned.lead@university.example")

it("has the phase, the mention and the task in its student's inbox", async () => {
  const rows = await lead()

  expect(rows).toHaveLength(3)
  expect(rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        what: "P1 was sent back",
        text: "Give DS-014 the unit of the test, and say who measures it.",
        from: "Dr. K. Mensah-Bonsu",
        project: expect.objectContaining({ code: "IGA-2026-412" }),
      }),
      expect.objectContaining({
        what: "Dr. K. Mensah-Bonsu mentioned you on P1.6 Master Design Spec, DS-014",
        text: "@Adjoa Nkansah which test measures this?",
      }),
      expect.objectContaining({
        kind: "task",
        text: "ACT-01 · Weekly Design Huddle — Foot Pedal",
        due: daysAfter(dayIn(new Date(), DEFAULT_ZONE), 5),
      }),
    ])
  )
})

it("leaves the samples that were there with what the inbox shows of them", async () => {
  expect(await inboxFor("test.lead@university.example")).toContainEqual(
    expect.objectContaining({
      what: "Check P2: P1 changed",
      project: expect.objectContaining({ code: "IGA-2026-008" }),
    })
  )
  expect(await inboxFor("visiting.lecturer@university.example")).toContainEqual(
    expect.objectContaining({
      what: "Approve minutes: AG-1 Review of the Slicer Specification",
      project: expect.objectContaining({ code: "IGA-2026-009" }),
    })
  )
  expect(await inboxFor("ops@imhogen.example")).toEqual([])
})

it("stays the same when it is seeded again", async () => {
  const first = await lead()

  await seed(testDatabaseUrl(), all)
  expect(await lead()).toEqual(first)
})
