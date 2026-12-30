import { afterAll, beforeAll, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { readMeetings } from "@/server/meetings/read-meetings"
import { listItems } from "@/server/minutes/list-items"
import { readMinutes } from "@/server/minutes/read-minutes"
import { listEmails } from "@/server/project-emails/read-emails"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { aroundTheWork } from "./rdp-488"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([aroundTheWork])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function asLeader() {
  const { rows } = await database.pool.query<{ actor: string; id: string }>(
    `SELECT people.id AS actor, projects.id FROM people, projects
     WHERE people.email = 'around.lead@university.example'
     AND projects.request_id = 'IGA-2026-488'`
  )

  const { actor, id: projectId } = rows[0]!

  return { ctx: { database, actor }, input: { projectId } }
}

it("has a meeting nobody confirmed, an email that was not sent, and final minutes with a late task", async () => {
  const { ctx, input } = await asLeader()
  const { upcoming, past } = await readMeetings({ ctx, input })
  const { drafts, sent } = await listEmails({ ctx, input })
  const { items } = await listItems({ ctx, input })

  expect(upcoming).toEqual([])
  expect(past).toMatchObject([{ status: "not_confirmed" }])
  expect(drafts).toMatchObject([
    { subject: "Thank you for the visit", state: "not_sent" },
  ])
  expect(sent).toEqual([])
  expect(items).toMatchObject([
    { id: "ACT-01", isMine: true, isPast: true, status: "Open" },
    { id: "ACT-02", isMine: true, isPast: false, status: "Open" },
  ])

  const minutes = await readMinutes({
    ctx,
    input: { ...input, minutesId: items[0]!.minutesId },
  })

  expect(minutes).toMatchObject({
    state: "finalized",
    final: { corrections: [{ text: "The sheet is 3 mm thick, not 2 mm." }] },
  })
})

it("changes nothing when it is seeded again", async () => {
  const { input } = await asLeader()

  const rowsNow = async () =>
    Promise.all(
      ["meetings", "project_emails", "meeting_minutes"].map(
        async (table) =>
          (
            await database.pool.query(
              `SELECT * FROM ${table} WHERE project_id = $1 ORDER BY id`,
              [input.projectId]
            )
          ).rows
      )
    )

  const before = await rowsNow()

  await seed(testDatabaseUrl(), all)
  expect(await rowsNow()).toEqual(before)
})
