import { afterAll, beforeAll, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { isPassed } from "@/lib/inbox"
import { dayIn, DEFAULT_ZONE } from "@/lib/minutes/meeting-time"
import { readInbox } from "@/server/inbox/read-inbox"
import { readCalendars } from "@/server/projects/read-calendar"
import { readTeam } from "@/server/projects/read-team"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { workScreensSample } from "./rdp-487"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([workScreensSample])

const [leader, other] = workScreensSample.people!

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function idIn(table: "people" | "projects", column: string, is: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    `SELECT id FROM ${table} WHERE ${column} = $1`,
    [is]
  )

  return rows[0]!.id
}

async function seenBy(email: string, code: string) {
  return {
    ctx: { database, actor: await idIn("people", "email", email) },
    input: { projectId: await idIn("projects", "request_id", code) },
  }
}

const inbox = async () =>
  readInbox({ ctx: (await seenBy(leader!.email, "IGA-2026-487")).ctx })

const calendars = async () =>
  readCalendars(await seenBy(leader!.email, "IGA-2026-487"))

it("has a late task first, then the comment and the other task", async () => {
  const [late, ...others] = await inbox()

  expect(late).toMatchObject({ kind: "task" })
  expect(isPassed(late!, dayIn(new Date(), DEFAULT_ZONE))).toBe(true)
  expect(others.map(({ kind }) => kind).toSorted()).toEqual(["mention", "task"])
})

it("has a calendar that was sent back over the one in force", async () => {
  const { open, agreed, may } = await calendars()

  expect(open).toMatchObject({ status: "sent_back" })
  expect(open!.reason).toContain("mid-semester exams")
  expect(agreed).toMatchObject({ status: "agreed" })
  expect(may).toEqual({ change: true, decide: false })
})

it("has a team whose leader still has to invite a supervisor", async () => {
  const team = await readTeam(await seenBy(other!.email, "IGA-2026-487-2"))

  expect(team.supervisor).toBeUndefined()
  expect(team.may.changeSupervisor).toBe(true)
})

it("stays the same when it is seeded again", async () => {
  const before = [await inbox(), await calendars()]

  await seed(testDatabaseUrl(), all)
  expect([await inbox(), await calendars()]).toEqual(before)
})
