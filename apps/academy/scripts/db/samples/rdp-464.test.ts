import { afterAll, beforeAll, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { readMeeting, readMeetings } from "@/server/meetings/read-meetings"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { meetingSample } from "./rdp-464"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([meetingSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function seenBy(name: string) {
  const { rows } = await database.pool.query<{ actor: string; id: string }>(
    `SELECT people.id AS actor, projects.id FROM people, projects
     WHERE people.email = $1 AND projects.request_id = 'IGA-2026-464'`,
    [`${name}@university.example`]
  )

  const { actor, id: projectId } = rows[0]!

  return { ctx: { database, actor }, input: { projectId } }
}

const titled = (lines: readonly { title: string; status: string }[]) =>
  lines.map(({ title, status }) => [title, status])

it("has three meetings to come, the soonest first, and one that took place", async () => {
  const { upcoming, past, plan } = await readMeetings(
    await seenBy("meeting.lead")
  )

  expect(titled(upcoming)).toEqual([
    ["P1 specification review", "confirmed"],
    ["Drum bearing check", "cancelled"],
    ["Lab visit, feed trials", "planned"],
  ])
  expect(titled(past)).toEqual([["Weekly huddle, drum feed", "took_place"]])
  expect(plan).toBeDefined()
})

it("has draft minutes of the confirmed ones", async () => {
  const at = await seenBy("meeting.second")
  const { upcoming, past } = await readMeetings(at)
  const minutes = []

  for (const { id } of [...upcoming, ...past]) {
    const shown = await readMeeting({
      ...at,
      input: { ...at.input, meetingId: id },
    })

    minutes.push(shown.minutes && [shown.minutes.title, shown.minutes.state])
  }

  expect(minutes).toEqual([
    ["P1 specification review", "draft"],
    null,
    undefined,
    ["Weekly huddle, drum feed", "draft"],
  ])
})

it("has one that the leader cancelled, whose minutes are gone", async () => {
  const at = await seenBy("meeting.lead")
  const { upcoming } = await readMeetings(at)
  const id = upcoming.find(({ title }) => title === "Drum bearing check")!.id

  expect(
    await readMeeting({ ...at, input: { ...at.input, meetingId: id } })
  ).toMatchObject({
    status: "cancelled",
    form: "Weekly Design Huddle & Lab Sync",
    where: "Mechanical lab 2",
    cancelled: { reason: "The bearings have not arrived", by: "Selasi Agbeko" },
    minutes: null,
    may: { confirm: false, delete: false, cancel: false, sendAgain: false },
    change: undefined,
  })
})

it("says Not sent beside everyone, as seeding sends no email", async () => {
  const at = await seenBy("meeting.lead")
  const { upcoming } = await readMeetings(at)

  const id = upcoming.find(
    ({ title }) => title === "P1 specification review"
  )!.id

  const shown = await readMeeting({
    ...at,
    input: { ...at.input, meetingId: id },
  })

  expect(shown.people.map(({ invitation }) => invitation)).toEqual(
    Array(4).fill("not_sent")
  )
  expect(shown.may.sendAgain).toBe(true)
})

it("has an observer, who sees no planned one", async () => {
  const { upcoming, past, plan } = await readMeetings(
    await seenBy("meeting.observer")
  )

  expect(titled([...upcoming, ...past])).toEqual([
    ["P1 specification review", "confirmed"],
    ["Drum bearing check", "cancelled"],
    ["Weekly huddle, drum feed", "took_place"],
  ])
  expect(plan).toBeUndefined()
})

it("sends no email, and stays the same when it is seeded again", async () => {
  const lead = await seenBy("meeting.lead")
  const first = await readMeetings(lead)

  await seed(testDatabaseUrl(), all)
  expect(await readMeetings(lead)).toEqual(first)

  const { rows } = await database.pool.query(
    "SELECT key FROM email_log WHERE kind = 'meeting'"
  )

  expect(rows).toEqual([])
})
